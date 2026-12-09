import { query } from "../config/db";

/**
 * Sign-in sessions, one row per sign-in.
 *
 * `users.refresh_token` holds one token per account and `last_login_at` only
 * moves at the password step, so they cannot say who is using the system right
 * now: an administrator signed in for a fortnight on refreshed tokens counted
 * as having no session, and three people signed in at once could not be
 * counted as three. Each completed sign-in now opens a row here, every
 * authenticated request keeps its `last_active_at` current, and sign-out,
 * suspension and a password change end it.
 */

/** A session is "active" if it has been used within this many minutes (the access-token lifetime). */
export const ACTIVE_WITHIN_MINUTES = 30;

/** SQL condition, on alias `s`, for a session in use right now. */
export const ACTIVE_SESSION = `s.ended_at IS NULL AND s.expires_at > NOW()
  AND s.last_active_at > NOW() - INTERVAL '${ACTIVE_WITHIN_MINUTES} minutes'`;

export async function openSession(userId: string, ip: string | undefined, userAgent: string | undefined): Promise<string> {
  const r = await query(
    `INSERT INTO user_sessions (user_id, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '7 days') RETURNING id`,
    [userId, ip ?? null, userAgent ?? null]
  );
  return r.rows[0].id;
}

/** The session a refresh token names, if it is still open. */
export async function findOpenSession(sessionId: string, userId: string) {
  const r = await query(
    `SELECT id FROM user_sessions
      WHERE id = $1 AND user_id = $2 AND ended_at IS NULL AND expires_at > NOW()`,
    [sessionId, userId]
  );
  return r.rows[0] ?? null;
}

/**
 * Marks a session as used. At most one write a minute per session, and never
 * awaited: a request must not fail or slow down because of bookkeeping.
 */
export function touchSession(sessionId: string) {
  query(
    `UPDATE user_sessions SET last_active_at = NOW()
      WHERE id = $1 AND ended_at IS NULL AND last_active_at < NOW() - INTERVAL '1 minute'`,
    [sessionId]
  ).catch((err) => console.error("[sessions] touch failed:", err.message));
}

export async function endSession(sessionId: string) {
  await query(`UPDATE user_sessions SET ended_at = NOW() WHERE id = $1 AND ended_at IS NULL`, [sessionId]);
}

/** Ends every open session of an account (suspension, password change). */
export async function endAllSessions(userId: string) {
  await query(`UPDATE user_sessions SET ended_at = NOW() WHERE user_id = $1 AND ended_at IS NULL`, [userId]);
}
