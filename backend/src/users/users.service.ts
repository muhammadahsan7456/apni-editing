import { Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { DeleteAccountDto, UpdateProfileDto } from './dto/users.dto';

@Injectable()
export class UsersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        emailVerified: true,
        createdAt: true,
        profile: true,
        settings: true,
        storageUsage: true,
      },
    });
    if (!user || user.status !== 'ACTIVE') throw new NotFoundException('User not found');
    return {
      ok: true,
      user: {
        ...user,
        storageUsage: user.storageUsage
          ? {
              usedBytes: Number(user.storageUsage.usedBytes),
              quotaBytes: Number(user.storageUsage.quotaBytes),
              fileCount: user.storageUsage.fileCount,
            }
          : null,
      },
    };
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        ...(dto.displayName !== undefined ? { displayName: dto.displayName.trim() } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio.trim() } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale.trim() } : {}),
      },
      create: {
        userId,
        displayName: dto.displayName?.trim() || 'Creator',
        bio: dto.bio?.trim(),
        locale: dto.locale?.trim() || 'en-PK',
      },
    });
    await this.audit.log({ userId, action: 'users.update_profile' });
    return { ok: true, profile };
  }

  async deleteMe(userId: string, dto: DeleteAccountDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') throw new NotFoundException('User not found');
    if (user.passwordHash) {
      const ok = await argon2.verify(user.passwordHash, dto.password);
      if (!ok) throw new UnauthorizedException('Incorrect password');
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.session.updateMany({ where: { userId }, data: { revokedAt: now } }),
      this.prisma.refreshToken.updateMany({ where: { userId }, data: { revokedAt: now } }),
      this.prisma.user.update({
        where: { id: userId },
        data: { status: 'DELETED', deletedAt: now },
      }),
    ]);

    await this.audit.log({ userId, action: 'users.delete_account' });
    return { ok: true, deleted: true };
  }
}
