import { expect } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { createUser, type NewUser } from "./auth/users";
import { openMigratedDb } from "./db/migrate";

export const ADMIN = { role: "admin", name: "แอดมิน", phone: "0811111111", password: "admin-pass-123" } as const;

type RequestOptions = Omit<RequestInit, "body"> & { cookie?: string; json?: unknown; form?: FormData };

/** A fresh in-memory app plus helpers to call it the way the browser does. */
export async function setupApp() {
  const db = openMigratedDb(":memory:");
  let clock = Date.parse("2026-12-01T09:00:00+07:00");
  const uploadDir = mkdtempSync(join(tmpdir(), "loanshark-uploads-"));
  const app = createApp({ db, now: () => clock, trustProxy: true, uploadDir });

  const request = (path: string, { cookie, json, form, ...init }: RequestOptions = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    if (json !== undefined) headers.set("content-type", "application/json");
    const body = form ?? (json === undefined ? undefined : JSON.stringify(json));
    return app.handle(new Request(`http://localhost${path}`, { ...init, headers, body }));
  };

  const login = (phone: string, password: string) =>
    request("/api/auth/login", { method: "POST", json: { phone, password } });

  /** Logs in and returns the `name=value` pair to send back as a Cookie header. */
  const sessionCookie = async (phone: string, password: string) => {
    const res = await login(phone, password);
    expect(res.status).toBe(200);
    return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  };

  /** Creates the user directly (as the seed script would) and signs them in. */
  const signIn = async (user: NewUser) => {
    const created = await createUser(db, user);
    return { user: created, cookie: await sessionCookie(user.phone, user.password) };
  };

  return {
    db,
    uploadDir,
    request,
    login,
    sessionCookie,
    signIn,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}
