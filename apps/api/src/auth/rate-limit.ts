export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

type Entry = { attempts: number; windowStart: number; lockedUntil?: number };

/**
 * Limits login attempts per key (phone + IP). LOGIN_MAX_FAILURES unsuccessful attempts within
 * LOGIN_LOCKOUT_MS lock the key for a full LOGIN_LOCKOUT_MS from the attempt that tripped it.
 * In memory: the app runs as a single process, and a restart forgetting counts is acceptable.
 */
export class LoginRateLimiter {
  private entries = new Map<string, Entry>();

  /** Milliseconds until the key may try again, or 0 if it is not locked. */
  lockedFor(key: string, now: number): number {
    const lockedUntil = this.current(key, now)?.lockedUntil;
    return lockedUntil ? lockedUntil - now : 0;
  }

  /**
   * Counts an attempt *before* the password is checked, so a burst of parallel requests cannot all
   * slip past the lock while the slow hash runs. Call `succeeded` to clear it on a correct password.
   */
  recordAttempt(key: string, now: number) {
    if (this.entries.size > 10_000) this.prune(now);
    const entry = this.current(key, now) ?? { attempts: 0, windowStart: now };
    entry.attempts++;
    if (entry.attempts >= LOGIN_MAX_FAILURES) entry.lockedUntil = now + LOGIN_LOCKOUT_MS;
    this.entries.set(key, entry);
  }

  succeeded(key: string) {
    this.entries.delete(key);
  }

  /** Drops finished windows and lockouts so keys that never come back do not pile up. */
  private prune(now: number) {
    for (const key of this.entries.keys()) this.current(key, now);
  }

  private current(key: string, now: number) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    const end = entry.lockedUntil ?? entry.windowStart + LOGIN_LOCKOUT_MS;
    if (now >= end) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }
}
