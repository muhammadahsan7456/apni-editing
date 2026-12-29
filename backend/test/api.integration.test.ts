import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Apni Editing API v1 (PostgreSQL integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const userA = {
    email: `qa-a-${Date.now()}@example.com`,
    password: 'StrongPassword#123',
    displayName: 'Ahsan QA',
  };
  const userB = {
    email: `qa-b-${Date.now()}@example.com`,
    password: 'StrongPassword#456',
    displayName: 'Other User',
  };

  let accessA = '';
  let refreshA = '';
  let accessB = '';
  let projectId = '';
  let versionId = '';
  let assetId = '';
  let exportJobId = '';

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { email: { in: [userA.email, userB.email] } } });
    }
    if (app) await app.close();
  });

  it('1. GET /api/v1/health verifies PostgreSQL connection', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.database).toBe('connected');
  });

  it('2. Registers, verifies email, logs in, and rotates refresh token', async () => {
    const reg = await request(app.getHttpServer()).post('/api/v1/auth/register').send(userA).expect(201);
    expect(reg.body.ok).toBe(true);
    expect(reg.body.devVerificationToken).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: reg.body.devVerificationToken })
      .expect(200);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userA.email, password: userA.password })
      .expect(200);
    expect(login.body.accessToken).toBeTruthy();
    expect(login.body.refreshToken).toBeTruthy();
    accessA = login.body.accessToken;
    refreshA = login.body.refreshToken;

    // Refresh token rotation
    const ref = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshA })
      .expect(200);
    expect(ref.body.accessToken).toBeTruthy();
    expect(ref.body.refreshToken).not.toBe(refreshA);

    // Reusing old refresh token must fail AND revoke the compromised session
    await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: refreshA }).expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${ref.body.accessToken}`)
      .expect(401);

    // Start a fresh clean session for the remaining tests
    const loginFresh = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userA.email, password: userA.password })
      .expect(200);
    refreshA = loginFresh.body.refreshToken;
    accessA = loginFresh.body.accessToken;
  });

  it('3. Enforces auth and user isolation on projects CRUD & versioning', async () => {
    await request(app.getHttpServer()).get('/api/v1/projects').expect(401);

    const create = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessA}`)
      .send({ name: 'Lahore Reel', width: 1080, height: 1920, fps: 30 })
      .expect(201);
    projectId = create.body.project.id;
    versionId = create.body.project.versions[0].id;

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${accessA}`)
      .send({ name: 'Lahore Reel v2', expectedVersion: 1 })
      .expect(200);
    expect(updated.body.project.name).toBe('Lahore Reel v2');
    expect(updated.body.project.currentVersion).toBe(2);

    // Optimistic version conflict
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${accessA}`)
      .send({ name: 'Stale', expectedVersion: 1 })
      .expect(409);

    // Restore v1
    const restored = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/versions/${versionId}/restore`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(201);
    expect(restored.body.project.currentVersion).toBe(3);

    // User B cannot access User A's project
    await request(app.getHttpServer()).post('/api/v1/auth/register').send(userB).expect(201);
    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userB.email, password: userB.password })
      .expect(200);
    accessB = loginB.body.accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${accessB}`)
      .expect(404);
  });

  it('4. Storage upload metadata, quota tracking, export jobs, settings & usage', async () => {
    const up = await request(app.getHttpServer())
      .post('/api/v1/storage/upload-url')
      .set('Authorization', `Bearer ${accessA}`)
      .send({ fileName: 'clip.mp4', mimeType: 'video/mp4', kind: 'VIDEO', sizeBytes: 2048, projectId })
      .expect(201);
    assetId = up.body.asset.id;

    await request(app.getHttpServer())
      .post(`/api/v1/storage/${assetId}/complete`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(201);

    const dl = await request(app.getHttpServer())
      .get(`/api/v1/storage/${assetId}/download-url`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(200);
    expect(dl.body.download.url).toContain('sig=');

    const ej = await request(app.getHttpServer())
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${accessA}`)
      .send({ projectId, fileName: 'out.mp4', preset: '1080p', fps: 30, width: 1920, height: 1080 })
      .expect(201);
    exportJobId = ej.body.job.id;

    await request(app.getHttpServer())
      .post(`/api/v1/exports/${exportJobId}/cancel`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/exports/${exportJobId}/retry`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(201);

    const usage = await request(app.getHttpServer())
      .get('/api/v1/usage')
      .set('Authorization', `Bearer ${accessA}`)
      .expect(200);
    expect(usage.body.usage.storageUsedBytes).toBe(2048);
    expect(usage.body.billingActive).toBe(false);

    await request(app.getHttpServer())
      .delete(`/api/v1/storage/${assetId}`)
      .set('Authorization', `Bearer ${accessA}`)
      .expect(200);
  });

  it('5. Logout, password reset, and account deletion', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessA}`)
      .expect(200);

    // Revoked session token must fail
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessA}`)
      .expect(401);

    const forgot = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: userA.email })
      .expect(200);
    expect(forgot.body.devResetToken).toBeTruthy();

    const nextPass = 'NewStrongPass#999';
    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token: forgot.body.devResetToken, newPassword: nextPass })
      .expect(200);

    const login2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userA.email, password: nextPass })
      .expect(200);
    accessA = login2.body.accessToken;

    await request(app.getHttpServer())
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessA}`)
      .send({ password: nextPass })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userA.email, password: nextPass })
      .expect(401);
  });
});
