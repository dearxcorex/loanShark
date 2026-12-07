import { describe, expect, test } from "bun:test";
import { allocatePayment, installmentStatus, isValidPaymentAmount, MAX_PAYMENT_SATANG } from "./allocate.ts";

/** Three instalments of 1,000 baht, nothing paid yet. */
const fresh = () => [
  { id: 11, seq: 1, amountSatang: 100_000, paidSatang: 0 },
  { id: 12, seq: 2, amountSatang: 100_000, paidSatang: 0 },
  { id: 13, seq: 3, amountSatang: 100_000, paidSatang: 0 },
];

describe("allocatePayment", () => {
  test("an exact payment pays the oldest instalment in full", () => {
    expect(allocatePayment(fresh(), 100_000)).toEqual({
      allocations: [{ installmentId: 11, seq: 1, amountSatang: 100_000 }],
      overpaidSatang: 0,
    });
  });

  test("a partial payment goes to the oldest instalment and leaves the rest owed", () => {
    expect(allocatePayment(fresh(), 40_000)).toEqual({
      allocations: [{ installmentId: 11, seq: 1, amountSatang: 40_000 }],
      overpaidSatang: 0,
    });
  });

  test("money left over spills to the next instalments in order", () => {
    expect(allocatePayment(fresh(), 250_000)).toEqual({
      allocations: [
        { installmentId: 11, seq: 1, amountSatang: 100_000 },
        { installmentId: 12, seq: 2, amountSatang: 100_000 },
        { installmentId: 13, seq: 3, amountSatang: 50_000 },
      ],
      overpaidSatang: 0,
    });
  });

  test("skips paid instalments and tops up a partly paid one first", () => {
    const schedule = [
      { id: 11, seq: 1, amountSatang: 100_000, paidSatang: 100_000 },
      { id: 12, seq: 2, amountSatang: 100_000, paidSatang: 30_000 },
      { id: 13, seq: 3, amountSatang: 100_000, paidSatang: 0 },
    ];
    expect(allocatePayment(schedule, 100_000)).toEqual({
      allocations: [
        { installmentId: 12, seq: 2, amountSatang: 70_000 },
        { installmentId: 13, seq: 3, amountSatang: 30_000 },
      ],
      overpaidSatang: 0,
    });
  });

  test("oldest means lowest seq, whatever order the rows arrive in", () => {
    const [a, b, c] = fresh();
    expect(allocatePayment([c!, a!, b!], 150_000).allocations).toEqual([
      { installmentId: 11, seq: 1, amountSatang: 100_000 },
      { installmentId: 12, seq: 2, amountSatang: 50_000 },
    ]);
  });

  test("money beyond the final instalment is reported as overpayment, not dropped", () => {
    expect(allocatePayment(fresh(), 320_050)).toEqual({
      allocations: [
        { installmentId: 11, seq: 1, amountSatang: 100_000 },
        { installmentId: 12, seq: 2, amountSatang: 100_000 },
        { installmentId: 13, seq: 3, amountSatang: 100_000 },
      ],
      overpaidSatang: 20_050,
    });
  });

  test("a payment on an already-settled loan is all overpayment", () => {
    const settled = fresh().map((i) => ({ ...i, paidSatang: i.amountSatang }));
    expect(allocatePayment(settled, 5_000)).toEqual({ allocations: [], overpaidSatang: 5_000 });
  });

  test("allocations plus overpayment always add up to the payment", () => {
    const schedule = [
      { id: 1, seq: 1, amountSatang: 333_300, paidSatang: 333_300 },
      { id: 2, seq: 2, amountSatang: 333_300, paidSatang: 12_345 },
      { id: 3, seq: 3, amountSatang: 333_400, paidSatang: 0 },
    ];
    for (const amount of [1, 99, 320_955, 320_956, 654_355, 654_356, 1_000_000]) {
      const { allocations, overpaidSatang } = allocatePayment(schedule, amount);
      const applied = allocations.reduce((sum, a) => sum + a.amountSatang, 0);
      expect(applied + overpaidSatang).toBe(amount);
      expect(allocations.every((a) => a.amountSatang > 0)).toBe(true);
    }
    expect(allocatePayment(schedule, 654_355).overpaidSatang).toBe(0);
    expect(allocatePayment(schedule, 654_356).overpaidSatang).toBe(1);
  });

  test("rejects amounts that are not positive whole satang", () => {
    for (const bad of [0, -100, 10.5, Number.NaN]) {
      expect(() => allocatePayment(fresh(), bad)).toThrow(RangeError);
    }
  });
});


describe("installmentStatus", () => {
  test("unpaid, partial, then paid as money comes in", () => {
    expect(installmentStatus(100_000, 0)).toBe("unpaid");
    expect(installmentStatus(100_000, 1)).toBe("partial");
    expect(installmentStatus(100_000, 99_999)).toBe("partial");
    expect(installmentStatus(100_000, 100_000)).toBe("paid");
  });
});

describe("isValidPaymentAmount", () => {
  test("positive whole satang up to the cap", () => {
    expect(isValidPaymentAmount(1)).toBe(true);
    expect(isValidPaymentAmount(MAX_PAYMENT_SATANG)).toBe(true);
    for (const bad of [0, -1, 10.5, MAX_PAYMENT_SATANG + 1, Number.NaN]) expect(isValidPaymentAmount(bad)).toBe(false);
  });
});
