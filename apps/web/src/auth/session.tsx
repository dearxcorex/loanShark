import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/api";

type MeResponse = NonNullable<Awaited<ReturnType<typeof api.auth.me.get>>["data"]>;
export type SessionUser = MeResponse;
export type Role = SessionUser["role"];

type SessionState = { status: "loading" } | { status: "signedOut" } | { status: "signedIn"; user: SessionUser };

export type LoginResult =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: "invalid_credentials" | "too_many_attempts" | "unavailable"; retryAfterSec?: number };

type SessionContextValue = {
  session: SessionState;
  login: (phone: string, password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  /** Replaces the signed-in user after a change the server confirmed (e.g. a new password). */
  setUser: (user: SessionUser) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

/** Where each role lands after login. */
export const homeFor = (role: Role) => (role === "admin" ? "/admin" : "/me");

export const CHANGE_PASSWORD_PATH = "/change-password";

/** Where a user goes after login: the password change screen while on a temporary password, else their home. */
export const landingFor = (user: SessionUser) => (user.mustChangePw ? CHANGE_PASSWORD_PATH : homeFor(user.role));

/** Holds who is signed in. The session itself is an httpOnly cookie; this only mirrors `/api/auth/me`. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "loading" });

  useEffect(() => {
    api.auth.me
      .get()
      .then(({ data }) => setSession(data ? { status: "signedIn", user: data } : { status: "signedOut" }))
      // Network failure: show the login page rather than a loading screen forever.
      .catch(() => setSession({ status: "signedOut" }));
  }, []);

  const login = useCallback(async (phone: string, password: string): Promise<LoginResult> => {
    const response = await api.auth.login.post({ phone, password }).catch(() => null);
    if (!response) return { ok: false, reason: "unavailable" };
    const { data, error, headers } = response;
    if (data) {
      setSession({ status: "signedIn", user: data });
      return { ok: true, user: data };
    }
    if (error?.status === 401) return { ok: false, reason: "invalid_credentials" };
    if (error?.status === 429) {
      const retryAfter = Number(new Headers(headers as HeadersInit).get("retry-after"));
      return { ok: false, reason: "too_many_attempts", retryAfterSec: retryAfter || undefined };
    }
    return { ok: false, reason: "unavailable" };
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout.post();
    setSession({ status: "signedOut" });
  }, []);

  const setUser = useCallback((user: SessionUser) => setSession({ status: "signedIn", user }), []);

  const value = useMemo(() => ({ session, login, logout, setUser }), [session, login, logout, setUser]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

/** The signed-in user. Only call below a <RequireRole> guard. */
export function useSignedInUser(): SessionUser {
  const { session } = useSession();
  if (session.status !== "signedIn") throw new Error("useSignedInUser called without a signed-in user");
  return session.user;
}
