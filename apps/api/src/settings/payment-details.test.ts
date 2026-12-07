import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { listAuditEntries } from "../audit/audit";
import { ALICE, png } from "../payments/slip-test-support";
import { ADMIN, setupApp } from "../test-support";

const DETAILS = {
  bankName: "กสิกรไทย",
  accountName: "สมชาย ใจดี",
  accountNumber: "123-4-56789-0",
  promptPayId: "0812345678",
};

async function setup() {
  const ctx = await setupApp();
  const admin = await ctx.signIn(ADMIN);
  const alice = await ctx.signIn(ALICE);

  /** Admin saves the details as the Settings form does: every text field, plus an optional QR file. */
  const save = (fields: Partial<Record<keyof typeof DETAILS, string>> & { qr?: File | string; removeQr?: string } = {}, cookie = admin.cookie) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...DETAILS, ...fields })) {
      form.append(key, value instanceof File ? value : String(value));
    }
    return ctx.request("/api/admin/settings/payment-details", { method: "PUT", cookie, form });
  };
  const read = (cookie: string) => ctx.request("/api/payment-details", { cookie });
  const qr = (cookie: string) => ctx.request("/api/payment-details/qr", { cookie });
  const json = async (res: Response) => ({ status: res.status, body: (await res.json()) as any });

  return { ...ctx, admin, alice, save, read, qr, json };
}

describe("payment details", () => {
  test("are empty until the admin sets them", async () => {
    const { alice, read, qr, json } = await setup();

    expect(await json(await read(alice.cookie))).toEqual({
      status: 200,
      body: { bankName: null, accountName: null, accountNumber: null, promptPayId: null, hasQr: false, qrMime: null },
    });
    expect((await qr(alice.cookie)).status).toBe(404);
  });

  test("the admin saves them and a borrower reads them back", async () => {
    const { alice, save, read, json } = await setup();

    const saved = await json(await save({ bankName: "  กสิกรไทย  " }));

    expect(saved).toEqual({ status: 200, body: { ...DETAILS, hasQr: false, qrMime: null } });
    expect((await json(await read(alice.cookie))).body).toEqual({ ...DETAILS, hasQr: false, qrMime: null });
  });

  test("saving writes one 'settings updated' audit entry with what changed", async () => {
    const { db, admin, save } = await setup();
    await save();
    await save({ bankName: "ไทยพาณิชย์" });

    const entries = listAuditEntries(db, { entity: "settings" });

    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual(
      expect.objectContaining({
        actorId: admin.user.id,
        action: "settings.updated",
        entity: "settings",
        entityId: null,
        data: { changes: { bankName: { from: "กสิกรไทย", to: "ไทยพาณิชย์" } } },
      }),
    );
    expect(entries[1]!.data).toEqual({
      changes: {
        bankName: { from: null, to: DETAILS.bankName },
        accountName: { from: null, to: DETAILS.accountName },
        accountNumber: { from: null, to: DETAILS.accountNumber },
        promptPayId: { from: null, to: DETAILS.promptPayId },
      },
    });
  });

  test("saving with nothing changed writes no audit entry", async () => {
    const { db, save } = await setup();
    await save();
    await save();

    expect(listAuditEntries(db, { entity: "settings" })).toHaveLength(1);
  });

  test("can be saved as JSON when there is no QR file", async () => {
    const { admin, request, json } = await setup();

    const res = await request("/api/admin/settings/payment-details", { method: "PUT", cookie: admin.cookie, json: DETAILS });

    expect(await json(res)).toEqual({ status: 200, body: { ...DETAILS, hasQr: false, qrMime: null } });
  });

  test("blank fields clear a detail", async () => {
    const { alice, save, read, json } = await setup();
    await save();

    await save({ promptPayId: "  " });

    expect((await json(await read(alice.cookie))).body.promptPayId).toBeNull();
  });

  test("invalid numbers are refused with a specific code and nothing is saved", async () => {
    const { db, alice, save, read, json } = await setup();

    expect(await json(await save({ accountNumber: "12-ab" }))).toEqual({ status: 422, body: { error: "invalid_account_number" } });
    expect(await json(await save({ promptPayId: "12345" }))).toEqual({ status: 422, body: { error: "invalid_promptpay_id" } });
    expect((await json(await read(alice.cookie))).body.bankName).toBeNull();
    expect(listAuditEntries(db, { entity: "settings" })).toHaveLength(0);
  });
});

describe("PromptPay QR image", () => {
  test("is uploaded with the details and served to signed-in users", async () => {
    const { admin, alice, save, read, qr, json } = await setup();
    const image = png();

    expect((await json(await save({ qr: image }))).body).toEqual(expect.objectContaining({ hasQr: true, qrMime: "image/png" }));

    expect((await json(await read(alice.cookie))).body.hasQr).toBe(true);
    for (const cookie of [alice.cookie, admin.cookie]) {
      const res = await qr(cookie);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(await image.arrayBuffer()));
    }
  });

  test("uses the same type and size checks as slips", async () => {
    const { save, json, uploadDir } = await setup();
    const fake = new File(["<svg onload=alert(1)>"], "qr.png", { type: "image/png" });
    const huge = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), new Uint8Array(5 * 1024 * 1024)], "qr.png");

    expect(await json(await save({ qr: fake }))).toEqual({ status: 422, body: { error: "invalid_file_type" } });
    expect(await json(await save({ qr: huge }))).toEqual({ status: 422, body: { error: "file_too_large" } });
    expect(readdirSync(uploadDir)).toEqual([]);
  });

  test("replacing the QR deletes the old file", async () => {
    const { save, qr, admin, uploadDir } = await setup();
    await save({ qr: png() });
    const second = png();

    await save({ qr: second });

    expect(readdirSync(uploadDir)).toHaveLength(1);
    expect(new Uint8Array(await (await qr(admin.cookie)).arrayBuffer())).toEqual(new Uint8Array(await second.arrayBuffer()));
  });

  test("saving without a file keeps the QR; removeQr deletes it", async () => {
    const { db, save, qr, admin, uploadDir, json } = await setup();
    await save({ qr: png() });

    expect((await json(await save({ bankName: "ออมสิน" }))).body.hasQr).toBe(true);
    expect((await json(await save({ bankName: "ออมสิน", removeQr: "true" }))).body.hasQr).toBe(false);

    expect((await qr(admin.cookie)).status).toBe(404);
    expect(readdirSync(uploadDir)).toEqual([]);
    expect(listAuditEntries(db, { entity: "settings" }).map((e) => e.data)).toEqual([
      { changes: { qr: { from: "set", to: null } } },
      { changes: { bankName: { from: DETAILS.bankName, to: "ออมสิน" } } },
      expect.objectContaining({ changes: expect.objectContaining({ qr: { from: null, to: "set" } }) }),
    ]);
  });

  test("an invalid detail alongside a new QR leaves no file behind", async () => {
    const { save, uploadDir } = await setup();

    expect((await save({ qr: png(), promptPayId: "1" })).status).toBe(422);

    expect(readdirSync(uploadDir)).toEqual([]);
  });
});

describe("access", () => {
  test("only an admin can change the details", async () => {
    const { alice, save } = await setup();

    expect((await save({}, alice.cookie)).status).toBe(403);
  });

  test("signed-out visitors cannot read the details or the QR", async () => {
    const { request } = await setup();

    expect((await request("/api/payment-details")).status).toBe(401);
    expect((await request("/api/payment-details/qr")).status).toBe(401);
    expect((await request("/api/admin/settings/payment-details", { method: "PUT", form: new FormData() })).status).toBe(401);
  });
});
