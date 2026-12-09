/**
 * ─────────────────────────────────────────────────────────────────────────────
 * WHERE A SIGN-IN IS KEPT: ONE PER TAB
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * The tokens used to live in localStorage, which every tab of the browser
 * shares, so signing in as somebody else in a second tab took over the first
 * one. Several people (a member, their manager, an officer) could not be signed
 * in side by side.
 *
 * Each tab now keeps its own sign-in in sessionStorage, which survives a reload
 * but belongs to that tab alone. localStorage keeps only a copy of the most
 * recent sign-in, so a newly opened tab (a link opened in a new tab, say)
 * starts signed in as that person instead of at the login page, and then goes
 * its own way.
 *
 * The server already treats every sign-in as its own session, so signing out
 * in one tab ends only that tab's session.
 */

const KEYS = {
  user: "coopinsight_user",
  access: "coopinsight_access_token",
  refresh: "coopinsight_refresh_token",
} as const;

type AuthKey = keyof typeof KEYS;

const ALL = Object.values(KEYS);

/** A new tab with no sign-in of its own starts from the latest one. */
function adoptLatest() {
  try {
    if (sessionStorage.getItem(KEYS.refresh) || !localStorage.getItem(KEYS.refresh)) return;
    for (const k of ALL) {
      const v = localStorage.getItem(k);
      if (v != null) sessionStorage.setItem(k, v);
    }
  } catch {
    // Storage blocked (private mode settings): nothing to adopt.
  }
}
adoptLatest();

/** True when the browser-wide copy is this tab's own sign-in. */
const ownsLatest = () => {
  const mine = sessionStorage.getItem(KEYS.refresh);
  return mine != null && localStorage.getItem(KEYS.refresh) === mine;
};

export const authStore = {
  get(key: AuthKey): string | null {
    return sessionStorage.getItem(KEYS[key]);
  },

  /** Updates this tab, and the browser-wide copy only if it is this tab's. */
  set(key: AuthKey, value: string) {
    const owns = ownsLatest();
    sessionStorage.setItem(KEYS[key], value);
    if (owns) localStorage.setItem(KEYS[key], value);
  },

  /** A fresh sign-in: this tab's, and the one new tabs will start from. */
  begin(accessToken: string, refreshToken: string) {
    for (const k of ALL) {
      sessionStorage.removeItem(k);
      localStorage.removeItem(k);
    }
    sessionStorage.setItem(KEYS.access, accessToken);
    sessionStorage.setItem(KEYS.refresh, refreshToken);
    localStorage.setItem(KEYS.access, accessToken);
    localStorage.setItem(KEYS.refresh, refreshToken);
  },

  /** Signs this tab out. Other tabs keep their own sign-ins. */
  clear() {
    if (ownsLatest()) for (const k of ALL) localStorage.removeItem(k);
    for (const k of ALL) sessionStorage.removeItem(k);
  },
};
