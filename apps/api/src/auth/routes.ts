import { normalizePhone } from "@loanshark/shared";
import { Elysia, t } from "elysia";
import { type AuthDeps, authGuards, publicUser } from "./guards";
import { LoginRateLimiter } from "./rate-limit";
import { createSession, deleteSession, SESSION_COOKIE, sessionToken } from "./sessions";
import { findUserByPhone, hashPassword } from "./users";

export type AuthRouteDeps = AuthDeps & {
  /** Mark the session cookie `Secure` (production, behind HTTPS). */
  secureCookies: boolean;
  /** Take the client IP from `X-Forwarded-For` (only behind a reverse proxy that sets it). */
  trustProxy: boolean;
};

/** Verifying against this when the phone is unknown keeps response times the same, so timing does not reveal which phones exist. */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(crypto.randomUUID()));

export function authRoutes({ db, now, secureCookies, trustProxy }: AuthRouteDeps) {
  const limiter = new LoginRateLimiter();

  const clientIp = (request: Request, socketIp: string | undefined) => {
    if (trustProxy) {
      // The proxy appends the address it saw; earlier entries are client-supplied and spoofable.
      const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
      if (forwarded) return forwarded;
    }
    return socketIp ?? "unknown";
  };

  return new Elysia({ prefix: "/auth" })
    .use(authGuards({ db, now }))
    .post(
      "/login",
      async ({ body, cookie, status, set, request, server }) => {
        const phone = normalizePhone(body.phone);
        const rateKey = `${phone ?? body.phone.trim()}|${clientIp(request, server?.requestIP(request)?.address)}`;

        const lockedMs = limiter.lockedFor(rateKey, now());
        if (lockedMs > 0) {
          set.headers["retry-after"] = String(Math.ceil(lockedMs / 1000));
          return status(429, { error: "too_many_attempts" as const });
        }

        limiter.recordAttempt(rateKey, now());
        const user = phone ? findUserByPhone(db, phone) : undefined;
        const passwordOk = await Bun.password.verify(body.password, user?.passwordHash ?? (await getDummyHash()));

        // One generic answer for unknown phone, wrong password and inactive account.
        if (!user || !passwordOk || !user.active) {
          return status(401, { error: "invalid_credentials" as const });
        }

        limiter.succeeded(rateKey);
        const session = createSession(db, user.id, now());
        cookie[SESSION_COOKIE]?.set({
          value: session.token,
          httpOnly: true,
          sameSite: "lax",
          secure: secureCookies,
          path: "/",
          expires: session.expiresAt,
        });
        return publicUser(user);
      },
      {
        // JSON only: a cross-site HTML form cannot send it without a CORS preflight (login CSRF).
        parse: "json",
        body: t.Object({
          phone: t.String({ maxLength: 32 }),
          password: t.String({ maxLength: 256 }),
        }),
      },
    )
    .post("/logout", ({ cookie, set }) => {
      const token = sessionToken(cookie);
      if (token) deleteSession(db, token);
      cookie[SESSION_COOKIE]?.remove();
      set.status = 204;
    })
    .get("/me", ({ user }) => publicUser(user), { requireUser: true });
}
