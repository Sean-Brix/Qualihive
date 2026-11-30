import { DEFAULT_STANDARD } from '@/features/monitoring/domain/qualitySpec';

/**
 * Every new assessment uses the fixed built-in standard. Legacy threshold
 * overrides in SQLite are intentionally ignored; archived verdicts retain
 * the standard snapshot recorded when their batch closed.
 */
export const readActiveStandard = () => DEFAULT_STANDARD;

export const useActiveStandard = readActiveStandard;
