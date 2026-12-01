/**
 * Changes to who can get into an account. Each one ends every existing session in the same
 * transaction as the change, so always pass a transaction.
 */
import 'server-only';
import { and, eq } from 'drizzle-orm';
import { passwordResetTokens, users } from '@/db/schema';
import type { Tx } from '@/db/rls';
import { revokeSessions } from './session-version';

type IdentityTx = Pick<Tx, 'update' | 'delete'>;

/**
 * Replace a password whose current value was just verified. Returns false, changing nothing, if it
 * changed in the meantime (for example, a reset finished first). Google/Apple links are kept: the
 * account's owner made this change.
 */
export async function replacePassword(
  tx: IdentityTx,
  userId: string,
  verifiedHash: string,
  newHash: string,
): Promise<boolean> {
  const updated = await tx
    .update(users)
    .set({ passwordHash: newHash })
    .where(and(eq(users.id, userId), eq(users.passwordHash, verifiedHash)))
    .returning({ id: users.id });
  if (updated.length !== 1) return false;
  await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
  await revokeSessions(tx, userId, { removeOAuth: false });
  return true;
}

/**
 * Call when an admin moves an account to a new email address. The previous holder loses all access:
 * password, sessions, reset links and Google/Apple. The new owner gets in with "Forgot password",
 * which also works for accounts without a password, and then confirms the new address.
 */
export async function resetAccessForNewEmail(tx: IdentityTx, userId: string): Promise<void> {
  await tx.update(users).set({ passwordHash: null, emailVerified: null }).where(eq(users.id, userId));
  await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
  await revokeSessions(tx, userId, { removeOAuth: true });
}
