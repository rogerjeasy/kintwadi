/**
 * Makes sign-in tokens (JWTs) revocable. Each account has a `session_version`, copied into its
 * token as `sv` at sign-in and checked whenever the session is read. Raising the number signs out
 * every existing session, including one held by whoever registered the address first.
 *
 * Tokens without `sv` are rejected: they were issued before this check, so we can't tell whether
 * they should have been revoked.
 */
import 'server-only';
import { eq, inArray, sql } from 'drizzle-orm';
import { accounts, membership, pushSubscription, users } from '@/db/schema';
import type { Tx } from '@/db/rls';

type Token = { sub?: string; sv?: unknown };
/** The account record Auth.js passes along at sign-in. */
type SignedInUser = { id?: string; sessionVersion?: unknown };

/**
 * Auth.js `jwt` callback logic. Returns the token, or null to end the session. Pass `signedIn`
 * only at sign-in. Errors from `read` propagate: Auth.js then treats the request as signed out.
 *
 * At sign-in, the token gets the version read together WITH the password or OAuth link, never a
 * newer one. Otherwise, a sign-in that started before a password reset could outlive it.
 */
export async function applySessionVersion<T extends Token>(
  token: T,
  signedIn: SignedInUser | undefined,
  read: (userId: string) => Promise<number | null>,
): Promise<T | null> {
  const userId = signedIn ? signedIn.id : token.sub;
  if (!userId) return null;
  const current = await read(userId);
  if (current === null) return null;
  if (signedIn) return signedIn.sessionVersion === current ? { ...token, sv: current } : null;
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
 * Sign the account out everywhere, and stop push notifications on every device: they can contain
 * care details, and don't need a session. Always pass a transaction, because the RLS context below
 * only lasts until it ends.
 *
 * `removeOAuth` also unlinks Google/Apple, because someone who
 * controlled the account before its owner did could have linked their own. Only use it when the
 * account has a password, or its owner could lose their only way to sign in.
 */
export async function revokeSessions(
  db: Pick<Tx, 'select' | 'update' | 'delete' | 'execute'>,
  userId: string,
  opts: { removeOAuth: boolean },
): Promise<void> {
  await db
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, userId));
  if (opts.removeOAuth) await db.delete(accounts).where(eq(accounts.userId, userId));

  // RLS lets the app role delete only the current user's subscriptions, so set that user first. The
  // admin connection bypasses RLS, so the delete must be limited to this user as well.
  await db.execute(sql`select set_config('app.current_user_id', ${userId}, true)`);
  await db.delete(pushSubscription).where(
    inArray(
      pushSubscription.membershipId,
      db.select({ id: membership.id }).from(membership).where(eq(membership.userId, userId)),
    ),
  );
}
