/**
 * Daily AI limits. Days are UTC, matching consume_ai_usage() in the database. Every limit can be
 * changed by env var without a code change; 0 turns that kind of AI call off.
 */
import 'server-only';

/** App-wide buckets. Per-caller buckets come from ./identity.ts. */
export const APP_BUCKET = 'app';
export const NIGHTLY_BUCKET = 'nightly';

function readLimit(name: string, fallback: number): number {
  const raw = process.env[name]?.trim() ?? '';
  // Strict on purpose: a typo must fall back to the safe default, never to "unlimited".
  return /^\d{1,6}$/.test(raw) ? Number(raw) : fallback;
}

export function aiLimits(): { account: number; app: number; nightly: number } {
  return {
    account: readLimit('AI_DAILY_LIMIT_PER_ACCOUNT', 5),
    app: readLimit('AI_DAILY_LIMIT_APP', 200),
    nightly: readLimit('AI_DAILY_LIMIT_NIGHTLY', 200),
  };
}

/** When today's counters stop applying. */
export function nextUtcMidnight(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}
