import { PrismaClient, PlanCode } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.subscriptionPlan.upsert({
    where: { code: PlanCode.FREE },
    update: {},
    create: {
      code: PlanCode.FREE,
      name: 'Free',
      monthlyPricePkr: 0,
      maxProjects: 20,
      maxStorageBytes: BigInt(1073741824), // 1 GB
      maxCloudExportsMo: 10,
      maxAiMinutesMo: 30,
      isActive: true,
      featuresJson: { localEditing: true, watermarkFree: true, cloudSync: true },
    },
  });

  await prisma.subscriptionPlan.upsert({
    where: { code: PlanCode.PRO },
    update: {},
    create: {
      code: PlanCode.PRO,
      name: 'Pro (Future)',
      monthlyPricePkr: 1500,
      maxProjects: 500,
      maxStorageBytes: BigInt(53687091200), // 50 GB
      maxCloudExportsMo: 200,
      maxAiMinutesMo: 600,
      isActive: false, // Billing is NOT active yet
      featuresJson: { localEditing: true, watermarkFree: true, cloudSync: true, priorityExports: true },
    },
  });
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
