import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { CreateProjectDto, CreateVersionDto, ListProjectsQueryDto, UpdateProjectDto } from './dto/projects.dto';

const checksumOf = (json: unknown) => createHash('sha256').update(JSON.stringify(json)).digest('hex').slice(0, 16);

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(userId: string, query: ListProjectsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.ProjectWhereInput = {
      userId,
      isDeleted: false,
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };

    const orderBy: Prisma.ProjectOrderByWithRelationInput =
      query.sort === 'name' ? { name: 'asc' } : query.sort === 'createdAt' ? { createdAt: 'desc' } : { updatedAt: 'desc' };

    const [items, total] = await Promise.all([
      this.prisma.project.findMany({ where, orderBy, skip, take: limit }),
      this.prisma.project.count({ where }),
    ]);

    return { ok: true, items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async create(userId: string, dto: CreateProjectDto) {
    const snapshot = (dto.snapshotJson ?? {
      version: 2,
      name: dto.name.trim(),
      settings: { width: dto.width ?? 1920, height: dto.height ?? 1080, fps: dto.fps ?? 30, background: '#000000' },
      tracks: [],
      assets: [],
    }) as Prisma.InputJsonValue;

    const project = await this.prisma.project.create({
      data: {
        userId,
        clientLocalId: dto.clientLocalId,
        name: dto.name.trim(),
        width: dto.width ?? 1920,
        height: dto.height ?? 1080,
        fps: dto.fps ?? 30,
        durationSec: dto.durationSec ?? 0,
        lastSyncedAt: new Date(),
        versions: {
          create: {
            versionNumber: 1,
            label: 'Initial version',
            snapshotJson: snapshot,
            checksum: checksumOf(snapshot),
            createdById: userId,
          },
        },
      },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });

    await this.audit.log({ userId, action: 'projects.create', entityType: 'Project', entityId: project.id });
    return { ok: true, project };
  }

  async getOne(userId: string, id: string) {
    const project = await this.prisma.project.findFirst({
      where: { id, userId, isDeleted: false },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!project) throw new NotFoundException('Project not found');
    return { ok: true, project };
  }

  async update(userId: string, id: string, dto: UpdateProjectDto) {
    const existing = await this.prisma.project.findFirst({ where: { id, userId, isDeleted: false } });
    if (!existing) throw new NotFoundException('Project not found');

    if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.currentVersion) {
      throw new ConflictException({
        message: 'Project was modified on another session or device. Reload latest version before saving.',
        serverVersion: existing.currentVersion,
      });
    }

    const project = await this.prisma.project.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.width !== undefined ? { width: dto.width } : {}),
        ...(dto.height !== undefined ? { height: dto.height } : {}),
        ...(dto.fps !== undefined ? { fps: dto.fps } : {}),
        ...(dto.durationSec !== undefined ? { durationSec: dto.durationSec } : {}),
        currentVersion: { increment: 1 },
        lastSyncedAt: new Date(),
      },
    });

    await this.audit.log({ userId, action: 'projects.update', entityType: 'Project', entityId: id });
    return { ok: true, project };
  }

  async remove(userId: string, id: string) {
    const existing = await this.prisma.project.findFirst({ where: { id, userId, isDeleted: false } });
    if (!existing) throw new NotFoundException('Project not found');

    await this.prisma.project.update({
      where: { id },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    await this.audit.log({ userId, action: 'projects.delete', entityType: 'Project', entityId: id });
    return { ok: true, deleted: true };
  }

  async listVersions(userId: string, projectId: string) {
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, userId, isDeleted: false } });
    if (!existing) throw new NotFoundException('Project not found');

    const versions = await this.prisma.projectVersion.findMany({
      where: { projectId },
      orderBy: { versionNumber: 'desc' },
      select: { id: true, versionNumber: true, label: true, checksum: true, createdAt: true },
    });
    return { ok: true, currentVersion: existing.currentVersion, versions };
  }

  async createVersion(userId: string, projectId: string, dto: CreateVersionDto) {
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, userId, isDeleted: false } });
    if (!existing) throw new NotFoundException('Project not found');

    if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.currentVersion) {
      throw new ConflictException({
        message: 'Version conflict: sync latest project before pushing a new snapshot.',
        serverVersion: existing.currentVersion,
      });
    }

    const nextVersion = existing.currentVersion + 1;
    const snapshot = dto.snapshotJson as Prisma.InputJsonValue;

    const [project, version] = await this.prisma.$transaction([
      this.prisma.project.update({
        where: { id: projectId },
        data: { currentVersion: nextVersion, lastSyncedAt: new Date() },
      }),
      this.prisma.projectVersion.create({
        data: {
          projectId,
          versionNumber: nextVersion,
          label: dto.label?.trim() || `Sync v${nextVersion}`,
          snapshotJson: snapshot,
          checksum: checksumOf(snapshot),
          createdById: userId,
        },
      }),
    ]);

    return { ok: true, project, version };
  }

  async restoreVersion(userId: string, projectId: string, versionId: string) {
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, userId, isDeleted: false } });
    if (!existing) throw new NotFoundException('Project not found');

    const target = await this.prisma.projectVersion.findFirst({ where: { id: versionId, projectId } });
    if (!target) throw new NotFoundException('Project version not found');

    const nextVersion = existing.currentVersion + 1;
    const [project, restored] = await this.prisma.$transaction([
      this.prisma.project.update({
        where: { id: projectId },
        data: { currentVersion: nextVersion, lastSyncedAt: new Date() },
      }),
      this.prisma.projectVersion.create({
        data: {
          projectId,
          versionNumber: nextVersion,
          label: `Restored from v${target.versionNumber}`,
          snapshotJson: target.snapshotJson as Prisma.InputJsonValue,
          checksum: target.checksum,
          createdById: userId,
        },
      }),
    ]);

    await this.audit.log({ userId, action: 'projects.restore_version', entityType: 'Project', entityId: projectId, meta: { restoredFrom: target.versionNumber } });
    return { ok: true, project, version: restored };
  }
}
