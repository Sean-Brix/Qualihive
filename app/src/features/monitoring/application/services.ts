import { db } from '@/core/database/client';
import { readCurrentAccountId } from '@/features/auth/application/sessionStore';
import { readActiveStandard } from '@/features/settings/application/standardStore';

import { DrizzleAlertRepository } from '../data/alertRepository';
import { DrizzleBatchRepository } from '../data/batchRepository';
import { DrizzleReadingRepository } from '../data/readingRepository';
import { BatchSession } from './batchSession';

/**
 * The app's long-lived collaborators, wired once against the single database
 * connection. Screens reach them through the stores; tests build their own
 * with in-memory repositories.
 */
export const readingRepository = new DrizzleReadingRepository(db);
export const batchRepository = new DrizzleBatchRepository(db);
export const alertRepository = new DrizzleAlertRepository(db);

/**
 * The session that files readings into batches and raises alerts.
 *
 * Uses the fixed reference standard and reads the current account through
 * a callback so sessions always belong to the signed-in operator.
 */
export const batchSession = new BatchSession({
  readings: readingRepository,
  batches: batchRepository,
  alerts: alertRepository,
  standard: readActiveStandard,
  accountId: readCurrentAccountId,
});
