import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { openDb } from "./db/client";
import { openMigratedDb } from "./db/migrate";

const get = (app: ReturnType<typeof createApp>, path: string) =>
  app.handle(new Request(`http://localhost${path}`));

describe("API", () => {
  test("health reports ok when the database answers", async () => {
    const app = createApp({ db: openDb(":memory:") });

    const res = await get(app, "/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });

  test("unknown API route is a JSON 404", async () => {
    const app = createApp({ db: openDb(":memory:") });

    const res = await get(app, "/api/nope");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  // `app.handle()` skips Bun's native router, so this needs a real server: with it, Elysia's coercion of
  // typed path params (`t.Integer` ids) threw "Attempting to change configurable attribute…" → 500.
  test("a listening server validates typed path params instead of failing with 500", async () => {
    const app = createApp({ db: openMigratedDb(":memory:") }).listen(0);
    try {
      const base = `http://localhost:${app.server?.port}`;
      const res = await fetch(`${base}/api/me/loans/1`);
      expect(res.status).toBe(401);
      expect((await fetch(`${base}/api/admin/loans/1`)).status).toBe(401);
    } finally {
      await app.stop();
    }
  });
});

describe("serving the built SPA", () => {
  let webDist: string;

  beforeAll(() => {
    webDist = mkdtempSync(join(tmpdir(), "loanshark-web-"));
    mkdirSync(join(webDist, "assets"));
    writeFileSync(join(webDist, "index.html"), "<!doctype html><div id=root></div>");
    writeFileSync(join(webDist, "assets", "app.js"), "console.log('app')");
  });

  afterAll(() => rmSync(webDist, { recursive: true, force: true }));

  test("serves built asset files", async () => {
    const app = createApp({ db: openDb(":memory:"), webDist });

    const res = await get(app, "/assets/app.js");

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log('app')");
  });

  test.each(["/", "/loans/42", "/admin/borrowers"])(
    "client route %s falls back to index.html",
    async (path) => {
      const app = createApp({ db: openDb(":memory:"), webDist });

      const res = await get(app, path);

      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(await res.text()).toContain('<div id=root>');
    },
  );

  test("unknown API routes stay JSON 404s, never index.html", async () => {
    const app = createApp({ db: openDb(":memory:"), webDist });

    const res = await get(app, "/api/loans/42");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  test("API still answers when the SPA is mounted", async () => {
    const app = createApp({ db: openDb(":memory:"), webDist });

    const res = await get(app, "/api/health");

    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });

  test("missing asset files are 404, not index.html", async () => {
    const app = createApp({ db: openDb(":memory:"), webDist });

    const res = await get(app, "/assets/missing.js");

    expect(res.status).toBe(404);
  });

  test("paths cannot escape the web dist directory", async () => {
    const app = createApp({ db: openDb(":memory:"), webDist });

    const res = await get(app, "/..%2f..%2fetc%2fpasswd");

    // Escaping paths are treated as an unknown client route.
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<div id=root>");
  });

  test("malformed URL escapes are a 404, not a server error", async () => {
    const app = createApp({ db: openDb(":memory:"), webDist });

    const res = await get(app, "/%E0%A4%A");

    expect(res.status).toBe(404);
  });
});
