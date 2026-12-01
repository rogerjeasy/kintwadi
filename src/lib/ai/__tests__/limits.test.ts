import { describe, it, expect, afterEach, vi } from 'vitest';
import { aiLimits, nextUtcMidnight } from '../limits';

afterEach(() => vi.unstubAllEnvs());

describe('aiLimits', () => {
  it('defaults to 5 per account and 200 for the app and nightly jobs', () => {
    vi.stubEnv('AI_DAILY_LIMIT_PER_ACCOUNT', '');
    vi.stubEnv('AI_DAILY_LIMIT_APP', '');
    vi.stubEnv('AI_DAILY_LIMIT_NIGHTLY', '');
    expect(aiLimits()).toEqual({ account: 5, app: 200, nightly: 200 });
  });
  it('reads overrides, and 0 is a kill switch', () => {
    vi.stubEnv('AI_DAILY_LIMIT_PER_ACCOUNT', '10');
    vi.stubEnv('AI_DAILY_LIMIT_APP', '0');
    expect(aiLimits()).toMatchObject({ account: 10, app: 0 });
  });
  it.each(['-1', 'lots', '1.5', '5abc', 'Infinity', '99999999999'])('ignores the invalid value %s', (v) => {
    vi.stubEnv('AI_DAILY_LIMIT_PER_ACCOUNT', v);
    expect(aiLimits().account).toBe(5);
  });
});

it('resets at the next UTC midnight', () => {
  expect(nextUtcMidnight(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z');
});
