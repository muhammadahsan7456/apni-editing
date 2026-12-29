import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { PlanCode } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto, VerifyEmailDto } from './dto/auth.dto';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private isProd() {
    return this.config.get<string>('NODE_ENV') === 'production';
  }

  private refreshTtlMs() {
    const days = Number(this.config.get<string>('REFRESH_TOKEN_EXPIRES_DAYS') || 30);
    return days * 24 * 60 * 60 * 1000;
  }

  private async signAccessToken(user: { id: string; email: string; role: string }, sessionId: string) {
    return this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role, sid: sessionId },
      {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: (this.config.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m') as never,
      },
    );
  }

  async register(dto: RegisterDto, meta: ClientMeta) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing && existing.status !== 'DELETED') {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const rawVerifyToken = randomToken();
    const verifyHash = sha256(rawVerifyToken);
    const freePlan = await this.prisma.subscriptionPlan.findUnique({ where: { code: PlanCode.FREE } });

    const user = await this.prisma.$transaction(async (tx) => {
      if (existing && existing.status === 'DELETED') {
        await tx.user.delete({ where: { id: existing.id } });
      }
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          profile: { create: { displayName: dto.displayName.trim() } },
          settings: { create: {} },
          storageUsage: { create: {} },
          emailVerifications: {
            create: {
              tokenHash: verifyHash,
              expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            },
          },
          ...(freePlan
            ? {
                subscriptions: {
                  create: { planId: freePlan.id, status: 'ACTIVE' },
                },
              }
            : {}),
        },
        select: { id: true, email: true, role: true, emailVerified: true, createdAt: true },
      });
      return created;
    });

    await this.audit.log({ userId: user.id, action: 'auth.register', ipAddress: meta.ip, userAgent: meta.userAgent });

    return {
      ok: true,
      user,
      message: 'Account created. Please verify your email.',
      ...(this.isProd() ? {} : { devVerificationToken: rawVerifyToken }),
    };
  }

  async verifyEmail(dto: VerifyEmailDto, meta: ClientMeta) {
    const tokenHash = sha256(dto.token.trim());
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } }),
    ]);

    await this.audit.log({ userId: record.userId, action: 'auth.verify_email', ipAddress: meta.ip, userAgent: meta.userAgent });
    return { ok: true, verified: true };
  }

  async login(dto: LoginDto, meta: ClientMeta) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true, settings: true },
    });

    if (!user || !user.passwordHash || user.status !== 'ACTIVE') {
      await this.audit.log({ action: 'auth.login_failed', ipAddress: meta.ip, userAgent: meta.userAgent, meta: { email } });
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) {
      await this.audit.log({ userId: user.id, action: 'auth.login_failed', ipAddress: meta.ip, userAgent: meta.userAgent });
      throw new UnauthorizedException('Invalid email or password');
    }

    const rawRefresh = randomToken();
    const refreshExpires = new Date(Date.now() + this.refreshTtlMs());

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        expiresAt: refreshExpires,
        refreshTokens: {
          create: {
            userId: user.id,
            tokenHash: sha256(rawRefresh),
            expiresAt: refreshExpires,
          },
        },
      },
    });

    const accessToken = await this.signAccessToken(user, session.id);
    const csrfToken = randomBytes(16).toString('hex');

    await this.audit.log({ userId: user.id, action: 'auth.login', entityType: 'Session', entityId: session.id, ipAddress: meta.ip, userAgent: meta.userAgent });

    return {
      accessToken,
      refreshToken: rawRefresh,
      csrfToken,
      sessionId: session.id,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        emailVerified: user.emailVerified,
        displayName: user.profile?.displayName ?? user.email.split('@')[0],
      },
    };
  }

  async refresh(rawToken: string, meta: ClientMeta) {
    if (!rawToken) throw new UnauthorizedException('Missing refresh token');
    const tokenHash = sha256(rawToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { session: true, user: { include: { profile: true } } },
    });

    if (!existing) throw new UnauthorizedException('Invalid refresh token');

    // Reuse detection: if an already-revoked token is replayed, revoke the entire session
    if (existing.revokedAt || existing.session.revokedAt) {
      await this.prisma.session.update({ where: { id: existing.sessionId }, data: { revokedAt: new Date() } });
      await this.audit.log({ userId: existing.userId, action: 'auth.refresh_reuse_detected', entityType: 'Session', entityId: existing.sessionId, ipAddress: meta.ip });
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (existing.expiresAt < new Date() || existing.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Refresh token expired');
    }

    const nextRaw = randomToken();
    const nextHash = sha256(nextRaw);
    const nextExpires = new Date(Date.now() + this.refreshTtlMs());

    await this.prisma.$transaction([
      this.prisma.refreshToken.update({ where: { id: existing.id }, data: { revokedAt: new Date(), replacedBy: nextHash } }),
      this.prisma.refreshToken.create({
        data: { userId: existing.userId, sessionId: existing.sessionId, tokenHash: nextHash, expiresAt: nextExpires },
      }),
      this.prisma.session.update({ where: { id: existing.sessionId }, data: { lastUsedAt: new Date(), expiresAt: nextExpires } }),
    ]);

    const accessToken = await this.signAccessToken(existing.user, existing.sessionId);
    const csrfToken = randomBytes(16).toString('hex');

    return {
      accessToken,
      refreshToken: nextRaw,
      csrfToken,
      user: {
        id: existing.user.id,
        email: existing.user.email,
        role: existing.user.role,
        emailVerified: existing.user.emailVerified,
        displayName: existing.user.profile?.displayName ?? existing.user.email.split('@')[0],
      },
    };
  }

  async logout(sessionId: string, userId: string, meta: ClientMeta) {
    await this.prisma.$transaction([
      this.prisma.session.updateMany({ where: { id: sessionId, userId }, data: { revokedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ userId, action: 'auth.logout', entityType: 'Session', entityId: sessionId, ipAddress: meta.ip, userAgent: meta.userAgent });
    return { ok: true };
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: ClientMeta) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    let devResetToken: string | undefined;

    if (user && user.status === 'ACTIVE') {
      const raw = randomToken();
      await this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      });
      if (!this.isProd()) devResetToken = raw;
      await this.audit.log({ userId: user.id, action: 'auth.forgot_password', ipAddress: meta.ip, userAgent: meta.userAgent });
    }

    return {
      ok: true,
      message: 'If an account with that email exists, a password reset link has been generated.',
      ...(devResetToken ? { devResetToken } : {}),
    };
  }

  async resetPassword(dto: ResetPasswordDto, meta: ClientMeta) {
    const tokenHash = sha256(dto.token.trim());
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: now } }),
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      this.prisma.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } }),
    ]);

    await this.audit.log({ userId: record.userId, action: 'auth.reset_password', ipAddress: meta.ip, userAgent: meta.userAgent });
    return { ok: true, message: 'Password updated. Please log in with your new password.' };
  }

  async listSessions(userId: string, currentSessionId: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: { id: true, userAgent: true, ipAddress: true, lastUsedAt: true, createdAt: true, expiresAt: true },
    });
    return { ok: true, sessions: rows.map((s) => ({ ...s, current: s.id === currentSessionId })) };
  }

  async revokeSession(userId: string, sessionId: string) {
    const now = new Date();
    const res = await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: now } });
    if (!res.count) throw new BadRequestException('Session not found');
    await this.prisma.refreshToken.updateMany({ where: { sessionId, userId, revokedAt: null }, data: { revokedAt: now } });
    return { ok: true };
  }
}
