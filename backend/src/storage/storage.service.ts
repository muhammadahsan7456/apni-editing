import { BadRequestException, Inject, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { LocalSignedStorageProvider } from './local-storage.provider';
import type { ObjectStorageProvider } from './storage.provider';
import type { RequestUploadUrlDto } from './dto/storage.dto';

const ALLOWED_MIME_PREFIXES = ['video/', 'audio/', 'image/', 'font/', 'application/font-'];

@Injectable()
export class StorageService {
  private readonly provider: ObjectStorageProvider;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {
    this.provider = new LocalSignedStorageProvider(this.config.get<string>('JWT_ACCESS_SECRET') || 'dev-storage-secret');
  }

  async list(userId: string) {
    const [assets, usage] = await Promise.all([
      this.prisma.cloudMediaAsset.findMany({
        where: { userId, status: { not: 'DELETED' } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.storageUsage.upsert({ where: { userId }, update: {}, create: { userId } }),
    ]);

    return {
      ok: true,
      provider: this.provider.name,
      assets: assets.map((a) => ({ ...a, sizeBytes: Number(a.sizeBytes) })),
      usage: {
        usedBytes: Number(usage.usedBytes),
        quotaBytes: Number(usage.quotaBytes),
        fileCount: usage.fileCount,
      },
    };
  }

  async createUploadUrl(userId: string, dto: RequestUploadUrlDto) {
    const mime = dto.mimeType.trim().toLowerCase();
    if (!ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p))) {
      throw new BadRequestException(`Unsupported media type: ${dto.mimeType}`);
    }

    if (dto.projectId) {
      const proj = await this.prisma.project.findFirst({ where: { id: dto.projectId, userId, isDeleted: false } });
      if (!proj) throw new NotFoundException('Project not found');
    }

    const usage = await this.prisma.storageUsage.upsert({ where: { userId }, update: {}, create: { userId } });
    if (Number(usage.usedBytes) + dto.sizeBytes > Number(usage.quotaBytes)) {
      throw new PayloadTooLargeException('Cloud storage quota exceeded');
    }

    const cleanName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'asset';
    const storageKey = `users/${userId}/${randomUUID()}-${cleanName}`;

    const asset = await this.prisma.cloudMediaAsset.create({
      data: {
        userId,
        projectId: dto.projectId ?? null,
        storageKey,
        fileName: dto.fileName.trim(),
        mimeType: mime,
        kind: dto.kind,
        sizeBytes: BigInt(dto.sizeBytes),
        durationSec: dto.durationSec,
        width: dto.width,
        height: dto.height,
        status: 'PENDING',
      },
    });

    const signed = await this.provider.createSignedUploadUrl(storageKey, mime, dto.sizeBytes);
    return {
      ok: true,
      asset: { ...asset, sizeBytes: Number(asset.sizeBytes) },
      upload: signed,
    };
  }

  async completeUpload(userId: string, assetId: string) {
    const asset = await this.prisma.cloudMediaAsset.findFirst({ where: { id: assetId, userId } });
    if (!asset || asset.status === 'DELETED') throw new NotFoundException('Media asset not found');
    if (asset.status === 'READY') return { ok: true, asset: { ...asset, sizeBytes: Number(asset.sizeBytes) } };

    const [updated] = await this.prisma.$transaction([
      this.prisma.cloudMediaAsset.update({ where: { id: assetId }, data: { status: 'READY' } }),
      this.prisma.storageUsage.upsert({
        where: { userId },
        update: { usedBytes: { increment: asset.sizeBytes }, fileCount: { increment: 1 } },
        create: { userId, usedBytes: asset.sizeBytes, fileCount: 1 },
      }),
    ]);

    await this.audit.log({ userId, action: 'storage.complete_upload', entityType: 'CloudMediaAsset', entityId: assetId });
    return { ok: true, asset: { ...updated, sizeBytes: Number(updated.sizeBytes) } };
  }

  async getDownloadUrl(userId: string, assetId: string) {
    const asset = await this.prisma.cloudMediaAsset.findFirst({ where: { id: assetId, userId, status: 'READY' } });
    if (!asset) throw new NotFoundException('Ready media asset not found');
    const download = await this.provider.createSignedDownloadUrl(asset.storageKey, asset.fileName);
    return { ok: true, download };
  }

  async remove(userId: string, assetId: string) {
    const asset = await this.prisma.cloudMediaAsset.findFirst({ where: { id: assetId, userId } });
    if (!asset || asset.status === 'DELETED') throw new NotFoundException('Media asset not found');

    await this.provider.deleteObject(asset.storageKey);

    await this.prisma.$transaction(async (tx) => {
      await tx.cloudMediaAsset.update({ where: { id: assetId }, data: { status: 'DELETED' } });
      if (asset.status === 'READY') {
        const usage = await tx.storageUsage.findUnique({ where: { userId } });
        if (usage) {
          const nextBytes = usage.usedBytes > asset.sizeBytes ? usage.usedBytes - asset.sizeBytes : BigInt(0);
          const nextCount = Math.max(0, usage.fileCount - 1);
          await tx.storageUsage.update({ where: { userId }, data: { usedBytes: nextBytes, fileCount: nextCount } });
        }
      }
    });

    await this.audit.log({ userId, action: 'storage.delete', entityType: 'CloudMediaAsset', entityId: assetId });
    return { ok: true, deleted: true };
  }
}
