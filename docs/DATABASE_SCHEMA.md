# Database Schema — PostgreSQL + Prisma

Schema location: `backend/prisma/schema.prisma`

## Core Models
1. **Identity & Auth:**
   - `User` (`id`, `email`, `passwordHash`, `googleSub`, `role`, `status`, `emailVerified`, `deletedAt`)
   - `UserProfile` (`userId`, `displayName`, `avatarUrl`, `bio`, `locale`, `country`)
   - `UserSettings` (`userId`, `theme`, `editorMode`, `defaultExport`, `defaultFps`, `autosaveSec`)
   - `Session` (`userId`, `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`, `lastUsedAt`)
   - `RefreshToken` (`userId`, `sessionId`, `tokenHash`, `replacedBy`, `expiresAt`, `revokedAt`)
   - `EmailVerificationToken` (`userId`, `tokenHash`, `expiresAt`, `usedAt`)
   - `PasswordResetToken` (`userId`, `tokenHash`, `expiresAt`, `usedAt`)
2. **Projects & Cloud Sync:**
   - `Project` (`userId`, `clientLocalId`, `name`, `width`, `height`, `fps`, `durationSec`, `schemaVersion`, `currentVersion`, `isDeleted`, `lastSyncedAt`)
   - `ProjectVersion` (`projectId`, `versionNumber`, `label`, `snapshotJson`, `checksum`, `createdById`)
3. **Cloud Storage Metadata (no video binaries in PostgreSQL):**
   - `CloudMediaAsset` (`userId`, `projectId`, `storageKey`, `fileName`, `mimeType`, `kind`, `sizeBytes`, `durationSec`, `width`, `height`, `status`)
   - `StorageUsage` (`userId`, `usedBytes`, `quotaBytes`, `fileCount`)
4. **Background Jobs & AI Tracking:**
   - `ExportJob` (`userId`, `projectId`, `fileName`, `preset`, `fps`, `width`, `height`, `status`, `progress`, `outputKey`, `errorMessage`, `attempts`)
   - `AiUsageRecord` (`userId`, `feature`, `provider`, `unitsUsed`, `unitType`)
5. **Future Commercial & Pakistan Billing (Inactive):**
   - `SubscriptionPlan` (`code`: `FREE`/`PRO`, `monthlyPricePkr`, `maxProjects`, `maxStorageBytes`, `maxCloudExportsMo`, `maxAiMinutesMo`, `isActive`)
   - `UserSubscription` (`userId`, `planId`, `status`, `currentPeriodStart`, `currentPeriodEnd`, `cancelAtPeriodEnd`)
   - `PaymentTransaction` (`userId`, `subscriptionId`, `provider`: `STUB`/`JAZZCASH`/`EASYPAISA`/`BANK_TRANSFER`, `providerRef`, `idempotencyKey`, `amountPkr`, `currency`, `status`)
   - `RefundRecord` (`transactionId`, `amountPkr`, `reason`, `status`, `providerRef`)
6. **Audit:**
   - `AuditLog` (`userId`, `action`, `entityType`, `entityId`, `ipAddress`, `userAgent`, `meta`)
