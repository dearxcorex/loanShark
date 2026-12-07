import { describe, expect, test } from "bun:test";
import { openOwedSatang, payInstallmentsOptions, planScheduleEdit } from "./schedule-edit.ts";

/** Instalment 1 paid, 2 part-paid, 3 untouched: 1,000 baht each. */
const schedule = () => [
  { id: 11, seq: 1, dueDate: "2027-01-01", amountSatang: 100_000, paidSatang: 100_000, status: "paid" as const },
  { id: 12, seq: 2, dueDate: "2027-02-01", amountSatang: 100_000, paidSatang: 40_000, status: "partial" as const },
  { id: 13, seq: 3, dueDate: "2027-03-01", amountSatang: 100_000, paidSatang: 0, status: "unpaid" as const },
];

const error = (edits: Parameters<typeof planScheduleEdit>[1]) => {
  const plan = planScheduleEdit(schedule(), edits);
  return "error" in plan ? plan.error : null;
};

describe("planScheduleEdit", () => {
  test("changes the due date and amount of an unpaid instalment and reports the new total", () => {
    const plan = planScheduleEdit(schedule(), [{ id: 13, dueDate: "2027-03-15", amountSatang: 120_000 }]);

    expect(plan).toEqual({
      changes: [
        {
          id: 13,
          seq: 3,
          before: { dueDate: "2027-03-01", amountSatang: 100_000, status: "unpaid" },
          after: { dueDate: "2027-03-15", amountSatang: 120_000, status: "unpaid" },
        },
      ],
      totalBeforeSatang: 300_000,
      totalAfterSatang: 320_000,
    });
  });

  test("edits that repeat the current values are not changes", () => {
    const plan = planScheduleEdit(schedule(), [
      { id: 11, dueDate: "2027-01-01", amountSatang: 100_000 },
      { id: 13, dueDate: "2027-03-01", amountSatang: 100_000 },
    ]);

    expect(plan).toEqual({ changes: [], totalBeforeSatang: 300_000, totalAfterSatang: 300_000 });
  });

  test("a part-paid instalment can go down to what was paid, which makes it paid", () => {
    const plan = planScheduleEdit(schedule(), [{ id: 12, dueDate: "2027-02-01", amountSatang: 40_000 }]);

    expect(plan).toMatchObject({
      changes: [{ id: 12, after: { amountSatang: 40_000, status: "paid" } }],
      totalAfterSatang: 240_000,
    });
  });

  test("a part-paid instalment cannot go below what was already paid", () => {
    expect(error([{ id: 12, dueDate: "2027-02-01", amountSatang: 39_999 }])).toBe("amount_below_paid");
  });

  test("a fully paid instalment's due date can be corrected; it stays paid", () => {
    const plan = planScheduleEdit(schedule(), [{ id: 11, dueDate: "2027-01-05", amountSatang: 100_000 }]);

    expect(plan).toEqual({
      changes: [
        {
          id: 11,
          seq: 1,
          before: { dueDate: "2027-01-01", amountSatang: 100_000, status: "paid" },
          after: { dueDate: "2027-01-05", amountSatang: 100_000, status: "paid" },
        },
      ],
      totalBeforeSatang: 300_000,
      totalAfterSatang: 300_000,
    });
  });

  test("a fully paid instalment's amount is locked", () => {
    expect(error([{ id: 11, dueDate: "2027-01-01", amountSatang: 90_000 }])).toBe("installment_locked");
    expect(error([{ id: 11, dueDate: "2027-01-05", amountSatang: 120_000 }])).toBe("installment_locked");
  });

  test("a paid instalment's new due date must still be in schedule order", () => {
    expect(error([{ id: 11, dueDate: "2027-02-02", amountSatang: 100_000 }])).toBe("due_dates_out_of_order");
  });

  test("a closed instalment is locked", () => {
    const rows = schedule().map((r) => (r.id === 13 ? { ...r, status: "closed" as const } : r));
    const plan = planScheduleEdit(rows, [{ id: 13, dueDate: "2027-03-02", amountSatang: 100_000 }]);
    expect(plan).toEqual({ error: "installment_locked" });
  });

  test("amounts must be positive whole satang", () => {
    expect(error([{ id: 13, dueDate: "2027-03-01", amountSatang: 0 }])).toBe("invalid_installment_amount");
    expect(error([{ id: 13, dueDate: "2027-03-01", amountSatang: -1 }])).toBe("invalid_installment_amount");
    expect(error([{ id: 13, dueDate: "2027-03-01", amountSatang: 10.5 }])).toBe("invalid_installment_amount");
  });

  test("due dates must be real dates and stay in schedule order", () => {
    expect(error([{ id: 13, dueDate: "2027-02-30", amountSatang: 100_000 }])).toBe("invalid_due_date");
    expect(error([{ id: 13, dueDate: "2027-01-31", amountSatang: 100_000 }])).toBe("due_dates_out_of_order");
    // The same day as the instalment before is fine.
    expect(error([{ id: 13, dueDate: "2027-02-01", amountSatang: 100_000 }])).toBeNull();
  });

  test("every edit must name an instalment of this loan, once", () => {
    expect(error([{ id: 99, dueDate: "2027-03-01", amountSatang: 100_000 }])).toBe("installment_not_found");
    expect(
      error([
        { id: 13, dueDate: "2027-03-01", amountSatang: 100_000 },
        { id: 13, dueDate: "2027-03-02", amountSatang: 100_000 },
      ]),
    ).toBe("installment_not_found");
  });
});

describe("openOwedSatang", () => {
  test("sums what is still owed on unpaid and part-paid instalments only", () => {
    expect(openOwedSatang(schedule())).toBe(160_000);
  });

  test("closed instalments are no longer owed", () => {
    const rows = schedule().map((r) => (r.status === "paid" ? r : { ...r, status: "closed" as const }));
    expect(openOwedSatang(rows)).toBe(0);
  });
});

describe("payInstallmentsOptions", () => {
  test("paying N instalments costs what is owed on the first N open ones, oldest first", () => {
    const rows = [...schedule(), { id: 14, seq: 4, dueDate: "2027-04-01", amountSatang: 100_000, paidSatang: 0, status: "unpaid" as const }];
    expect(payInstallmentsOptions(rows)).toEqual([
      { count: 1, throughSeq: 2, amountSatang: 60_000 },
      { count: 2, throughSeq: 3, amountSatang: 160_000 },
      { count: 3, throughSeq: 4, amountSatang: 260_000 },
    ]);
  });

  test("instalments arrive in any order; closed and paid ones are skipped", () => {
    const rows = schedule()
      .reverse()
      .map((r) => (r.id === 13 ? { ...r, status: "closed" as const } : r));
    expect(payInstallmentsOptions(rows)).toEqual([{ count: 1, throughSeq: 2, amountSatang: 60_000 }]);
  });

  test("nothing open, no options", () => {
    expect(payInstallmentsOptions(schedule().filter((r) => r.status === "paid"))).toEqual([]);
  });
});
