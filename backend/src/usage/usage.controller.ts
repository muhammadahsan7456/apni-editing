import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('usage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('usage')
export class UsageController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async getUsage(@CurrentUser() user: AuthUser) {
    const [storage, projectCount, exportCount, subscription, aiAggregate] = await Promise.all([
      this.prisma.storageUsage.findUnique({ where: { userId: user.id } }),
      this.prisma.project.count({ where: { userId: user.id, isDeleted: false } }),
      this.prisma.exportJob.count({ where: { userId: user.id } }),
      this.prisma.userSubscription.findFirst({
        where: { userId: user.id, status: 'ACTIVE' },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.aiUsageRecord.aggregate({
        where: { userId: user.id },
        _sum: { unitsUsed: true },
      }),
    ]);

    return {
      ok: true,
      billingActive: false,
      plan: subscription?.plan
        ? {
            code: subscription.plan.code,
            name: subscription.plan.name,
            maxProjects: subscription.plan.maxProjects,
            maxStorageBytes: Number(subscription.plan.maxStorageBytes),
            maxCloudExportsMo: subscription.plan.maxCloudExportsMo,
            maxAiMinutesMo: subscription.plan.maxAiMinutesMo,
          }
        : { code: 'FREE', name: 'Free', maxProjects: 20, maxStorageBytes: 1073741824, maxCloudExportsMo: 10, maxAiMinutesMo: 30 },
      usage: {
        projects: projectCount,
        storageUsedBytes: Number(storage?.usedBytes ?? 0),
        storageQuotaBytes: Number(storage?.quotaBytes ?? 1073741824),
        fileCount: storage?.fileCount ?? 0,
        exportJobs: exportCount,
        aiUnitsUsed: aiAggregate._sum.unitsUsed ?? 0,
      },
    };
  }
}
