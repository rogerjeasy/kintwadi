/**
 * Makes sign-in tokens (JWTs) revocable. Each account has a `session_version`, copied into its
 * token as `sv` at sign-in and checked whenever the session is read. Raising the number signs out
 * every existing session, including one held by whoever registered the address first.
 *
 * Tokens without `sv` are rejected: they were issued before this check, so we can't tell whether
 * they should have been revoked.
 */
import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { accounts, users } from '@/db/schema';
import type { Tx } from '@/db/rls';

type Token = { sub?: string; sv?: unknown };

/**
 * Auth.js `jwt` callback logic. Returns the token, or null to end the session. Pass
 * `signedInUserId` only at sign-in. Errors from `read` propagate: Auth.js then treats the request
 * as signed out.
 */
export async function applySessionVersion<T extends Token>(
  token: T,
  signedInUserId: string | undefined,
  read: (userId: string) => Promise<number | null>,
): Promise<T | null> {
  const userId = signedInUserId ?? token.sub;
  if (!userId) return null;
  const current = await read(userId);
  if (current === null) return null;
  if (signedInUserId) return { ...token, sv: current };
  return token.sv === current ? token : null;
}

export async function readSessionVersion(db: Pick<Tx, 'select'>, userId: string): Promise<number | null> {
  const [row] = await db
    .select({ version: users.sessionVersion })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.version ?? null;
}

/**
 * Sign the account out everywhere. `removeOAuth` also unlinks Google/Apple, because someone who
 * controlled the account before its owner did could have linked their own. Only use it when the
 * account has a password, or its owner could lose their only way to sign in.
 */
export async function revokeSessions(
  db: Pick<Tx, 'update' | 'delete'>,
  userId: string,
  opts: { removeOAuth: boolean },
): Promise<void> {
  await db
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, userId));
  if (opts.removeOAuth) await db.delete(accounts).where(eq(accounts.userId, userId));
}
