import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { CreateExportJobDto } from './dto/exports.dto';

@Injectable()
export class ExportsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(userId: string) {
    const jobs = await this.prisma.exportJob.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { ok: true, jobs };
  }

  async create(userId: string, dto: CreateExportJobDto) {
    if (dto.projectId) {
      const p = await this.prisma.project.findFirst({ where: { id: dto.projectId, userId, isDeleted: false } });
      if (!p) throw new NotFoundException('Project not found');
    }

    const job = await this.prisma.exportJob.create({
      data: {
        userId,
        projectId: dto.projectId ?? null,
        fileName: dto.fileName.trim(),
        preset: dto.preset,
        fps: dto.fps ?? 30,
        width: dto.width ?? 1920,
        height: dto.height ?? 1080,
        status: 'QUEUED',
        progress: 0,
      },
    });
    await this.audit.log({ userId, action: 'exports.create_job', entityType: 'ExportJob', entityId: job.id });
    return { ok: true, job };
  }

  async getOne(userId: string, id: string) {
    const job = await this.prisma.exportJob.findFirst({ where: { id, userId } });
    if (!job) throw new NotFoundException('Export job not found');
    return { ok: true, job };
  }

  async cancel(userId: string, id: string) {
    const job = await this.prisma.exportJob.findFirst({ where: { id, userId } });
    if (!job) throw new NotFoundException('Export job not found');
    if (job.status !== 'QUEUED' && job.status !== 'PROCESSING') {
      throw new BadRequestException(`Cannot cancel job in status ${job.status}`);
    }
    const updated = await this.prisma.exportJob.update({
      where: { id },
      data: { status: 'CANCELLED', finishedAt: new Date() },
    });
    return { ok: true, job: updated };
  }

  async retry(userId: string, id: string) {
    const job = await this.prisma.exportJob.findFirst({ where: { id, userId } });
    if (!job) throw new NotFoundException('Export job not found');
    if (job.status !== 'FAILED' && job.status !== 'CANCELLED') {
      throw new BadRequestException(`Cannot retry job in status ${job.status}`);
    }
    const updated = await this.prisma.exportJob.update({
      where: { id },
      data: { status: 'QUEUED', progress: 0, errorMessage: null, attempts: { increment: 1 }, finishedAt: null },
    });
    return { ok: true, job: updated };
  }
}
