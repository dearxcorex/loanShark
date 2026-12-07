import { expect } from "bun:test";
import { ADMIN, setupApp } from "../test-support";

export const ALICE = { role: "borrower", name: "สมชาย ใจดี", phone: "0822222222", password: "alice-pass-1" } as const;
export const BOB = { role: "borrower", name: "มานี มีนา", phone: "0833333333", password: "bob-pass-12" } as const;

export const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
let seed = 0;
/** A distinct small "PNG" each call, so its SHA-256 differs from every other. */
export const png = (extra = ++seed) => new File([new Uint8Array([...PNG_HEADER, extra & 0xff, extra >> 8])], "slip.png", { type: "image/png" });

/** Admin, Alice and Bob signed in; Alice and Bob each have an active loan of 3 × 1,000 baht. */
export async function setupSlips() {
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

