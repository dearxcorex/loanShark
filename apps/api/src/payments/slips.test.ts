import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { eq } from "drizzle-orm";
import { installments, loans, payments } from "../db/schema";
import { ADMIN, setupApp } from "../test-support";

const ALICE = { role: "borrower", name: "สมชาย ใจดี", phone: "0822222222", password: "alice-pass-1" } as const;
const BOB = { role: "borrower", name: "มานี มีนา", phone: "0833333333", password: "bob-pass-12" } as const;

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
let seed = 0;
/** A distinct small "PNG" each call, so its SHA-256 differs from every other. */
const png = (extra = ++seed) => new File([new Uint8Array([...PNG_HEADER, extra & 0xff, extra >> 8])], "slip.png", { type: "image/png" });

/** Admin, Alice and Bob signed in; Alice and Bob each have an active loan of 3 × 1,000 baht. */
async function setup() {
  const ctx = await setupApp();
  const admin = await ctx.signIn(ADMIN);
  const alice = await ctx.signIn(ALICE);
  const bob = await ctx.signIn(BOB);

  const createLoan = async (borrowerId: number) => {
    const res = await ctx.request("/api/admin/loans", {
      method: "POST",
      cookie: admin.cookie,
      json: {
        borrowerId,
        principalSatang: 300_000,
        interestBp: 0,
        interestPeriod: "month",
        frequency: "monthly",
        installmentCount: 3,
        startDate: "2026-11-02",
      },
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: number }).id;
  };
  const aliceLoan = await createLoan(alice.user.id);
  const bobLoan = await createLoan(bob.user.id);

  const upload = (cookie: string, fields: { loanId?: number; amountSatang?: number | string; transferredAt?: string; note?: string; slip?: File | string } = {}) => {
    const form = new FormData();
    const values = {
      loanId: aliceLoan,
      amountSatang: 100_000,
      transferredAt: "2026-12-01T08:30:00+07:00",
      slip: png(),
      ...fields,
    };
    for (const [key, value] of Object.entries(values)) {
      if (value !== undefined) form.append(key, value instanceof File ? value : String(value));
    }
    return ctx.request("/api/me/payments", { method: "POST", cookie, form });
  };

  const json = async (res: Response) => ({ status: res.status, body: (await res.json()) as any });

  return { ...ctx, admin, alice, bob, aliceLoan, bobLoan, upload, json };
}

describe("borrower uploads a slip", () => {
  test("saves a pending payment that does not touch the instalments", async () => {
    const { alice, aliceLoan, upload, json, db } = await setup();

    const { status, body } = await json(await upload(alice.cookie, { note: "  โอนจาก KBank  " }));

    expect(status).toBe(201);
    expect(body).toEqual(
      expect.objectContaining({
        loanId: aliceLoan,
        amountSatang: 100_000,
        transferredAt: "2026-12-01T01:30:00.000Z",
        status: "pending",
        source: "slip",
        note: "โอนจาก KBank",
        rejectReason: null,
        hasSlip: true,
      }),
    );
    const schedule = db.select().from(installments).where(eq(installments.loanId, aliceLoan)).all();
    expect(schedule.every((i) => i.paidSatang === 0 && i.status === "unpaid")).toBe(true);
    const row = db.select().from(payments).where(eq(payments.id, body.id)).get()!;
    expect(row.slipSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.reviewedBy).toBeNull();
  });

  test("stores the file under a random name in the upload directory", async () => {
    const { alice, upload, json, db, uploadDir } = await setup();

    const { body } = await json(await upload(alice.cookie, { slip: png() }));

    const row = db.select().from(payments).where(eq(payments.id, body.id)).get()!;
    expect(row.slipPath).toMatch(/^[0-9a-f]{32}\.png$/);
    expect(readdirSync(uploadDir)).toEqual([row.slipPath!]);
  });

  test("shows up in the borrower's payment history as pending, newest first", async () => {
    const { alice, upload, json, request, advance } = await setup();
    const first = (await json(await upload(alice.cookie))).body;
    advance(60_000);
    const second = (await json(await upload(alice.cookie, { amountSatang: 50_000 }))).body;

    const { status, body } = await json(await request("/api/me/payments", { cookie: alice.cookie }));

    expect(status).toBe(200);
    expect(body.map((p: { id: number }) => p.id)).toEqual([second.id, first.id]);
    expect(body[0]).toEqual(expect.objectContaining({ status: "pending", amountSatang: 50_000 }));
  });

  test("the admin sees the pending slip in the loan's payment history", async () => {
    const { admin, alice, aliceLoan, upload, json, request } = await setup();
    const uploaded = (await json(await upload(alice.cookie))).body;

    const { body } = await json(await request(`/api/admin/loans/${aliceLoan}`, { cookie: admin.cookie }));

    expect(body.paidSatang).toBe(0);
    expect(body.payments).toEqual([
      expect.objectContaining({ id: uploaded.id, status: "pending", source: "slip", hasSlip: true, allocations: [] }),
    ]);
  });
});

describe("slip validation", () => {
  test("rejects a file whose content is not JPG/PNG/WebP/PDF, even named .png", async () => {
    const { alice, upload, json, uploadDir } = await setup();
    const fake = new File(["<html><script>alert(1)</script>"], "slip.png", { type: "image/png" });

    const { status, body } = await json(await upload(alice.cookie, { slip: fake }));

    expect(status).toBe(422);
    expect(body).toEqual({ error: "invalid_file_type" });
    expect(readdirSync(uploadDir)).toEqual([]);
  });

  test("rejects a file over 5 MB", async () => {
    const { alice, upload, json } = await setup();
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PNG_HEADER);

    const { status, body } = await json(await upload(alice.cookie, { slip: new File([big], "big.png") }));

    expect(status).toBe(422);
    expect(body).toEqual({ error: "file_too_large" });
  });

  test("rejects an identical file uploaded again, without leaving a second copy on disk", async () => {
    const { alice, upload, json, uploadDir } = await setup();
    const slip = png();
    expect((await upload(alice.cookie, { slip })).status).toBe(201);

    const { status, body } = await json(await upload(alice.cookie, { slip, amountSatang: 1 }));

    expect(status).toBe(409);
    expect(body).toEqual({ error: "duplicate_slip" });
    expect(readdirSync(uploadDir)).toHaveLength(1);
  });

  test("removes the stored file when saving the payment fails", async () => {
    const { alice, upload, uploadDir, db } = await setup();
    // A trigger makes the insert fail after the file has been written.
    db.$client.exec(`CREATE TRIGGER fail_insert BEFORE INSERT ON payments BEGIN SELECT RAISE(ABORT, 'boom'); END;`);

    const res = await upload(alice.cookie);

    expect(res.status).toBe(500);
    expect(readdirSync(uploadDir)).toEqual([]);
  });

  test.each([
    [0, "invalid_amount"],
    [-100, "invalid_amount"],
    [10.5, "invalid_amount"],
  ])("rejects amount %p", async (amountSatang, error) => {
    const { alice, upload, json } = await setup();
    const { status, body } = await json(await upload(alice.cookie, { amountSatang }));
    expect(status).toBe(422);
    expect(body).toEqual({ error });
  });

  test("rejects a transfer time in the future", async () => {
    const { alice, upload, json } = await setup();
    const { status, body } = await json(await upload(alice.cookie, { transferredAt: "2026-12-02T09:00:00+07:00" }));
    expect(status).toBe(422);
    expect(body).toEqual({ error: "invalid_transferred_at" });
  });

  test("rejects a loan that is not active", async () => {
    const { alice, aliceLoan, upload, json, db, uploadDir } = await setup();
    db.update(loans).set({ status: "settled" }).where(eq(loans.id, aliceLoan)).run();

    const { status, body } = await json(await upload(alice.cookie));

    expect(status).toBe(422);
    expect(body).toEqual({ error: "loan_not_active" });
    expect(readdirSync(uploadDir)).toEqual([]);
  });

  test("a slip that is not a file is a validation error", async () => {
    const { alice, upload } = await setup();
    expect((await upload(alice.cookie, { slip: "not a file" })).status).toBe(422);
  });
});

describe("slip file", () => {
  test("the owning borrower and any admin can fetch it, with its sniffed content type", async () => {
    const { admin, alice, upload, json, request } = await setup();
    const slip = png(4242);
    const { body } = await json(await upload(alice.cookie, { slip }));

    for (const cookie of [alice.cookie, admin.cookie]) {
      const res = await request(`/api/payments/${body.id}/slip`, { cookie });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(await slip.arrayBuffer()));
    }
  });

  test("needs a session", async () => {
    const { alice, upload, json, request } = await setup();
    const { body } = await json(await upload(alice.cookie));
    expect((await request(`/api/payments/${body.id}/slip`)).status).toBe(401);
  });

  test("a manual payment has no slip: 404", async () => {
    const { admin, aliceLoan, request } = await setup();
    const res = await request(`/api/admin/loans/${aliceLoan}/payments`, {
      method: "POST",
      cookie: admin.cookie,
      json: { amountSatang: 100, transferredAt: "2026-12-01T08:30:00+07:00" },
    });
    const { payment } = (await res.json()) as { payment: { id: number } };
    expect((await request(`/api/payments/${payment.id}/slip`, { cookie: admin.cookie })).status).toBe(404);
  });
});

describe("authorization", () => {
  test("borrower B cannot fetch borrower A's slip file: 404, same as a missing one", async () => {
    const { alice, bob, upload, json, request } = await setup();
    const { body } = await json(await upload(alice.cookie));

    const res = await request(`/api/payments/${body.id}/slip`, { cookie: bob.cookie });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
    expect((await request(`/api/payments/999999/slip`, { cookie: bob.cookie })).status).toBe(404);
  });

  test("borrower B cannot fetch borrower A's payment, nor see it in their history", async () => {
    const { alice, bob, upload, json, request } = await setup();
    const { body } = await json(await upload(alice.cookie));

    expect((await request(`/api/me/payments/${body.id}`, { cookie: alice.cookie })).status).toBe(200);
    const asBob = await json(await request(`/api/me/payments/${body.id}`, { cookie: bob.cookie }));
    expect(asBob).toEqual({ status: 404, body: { error: "not_found" } });
    expect((await json(await request("/api/me/payments", { cookie: bob.cookie }))).body).toEqual([]);
  });

  test("borrower B cannot upload against borrower A's loan, and nothing is stored", async () => {
    const { bob, aliceLoan, upload, json, uploadDir, db } = await setup();

    const { status, body } = await json(await upload(bob.cookie, { loanId: aliceLoan }));

    expect(status).toBe(404);
    expect(body).toEqual({ error: "not_found" });
    expect(readdirSync(uploadDir)).toEqual([]);
    expect(db.select().from(payments).all()).toEqual([]);
  });

  test("admins cannot upload as a borrower", async () => {
    const { admin, upload, request } = await setup();
    expect((await upload(admin.cookie)).status).toBe(403);
    expect((await request("/api/me/payments", { cookie: admin.cookie })).status).toBe(403);
  });
});
