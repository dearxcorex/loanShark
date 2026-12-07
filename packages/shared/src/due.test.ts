import { describe, expect, test } from "bun:test";
import { daysUntilDue, dueAlert, dueState } from "./due.ts";

/** An instant in Bangkok local time (UTC+7). */
const bkk = (local: string) => Date.parse(`${local}+07:00`);

const owe = (dueDate: string, amountSatang = 100_000, paidSatang = 0) => ({ dueDate, amountSatang, paidSatang });

describe("dueState", () => {
  test("more than 3 days away is upcoming", () => {
    expect(dueState(owe("2026-12-10"), bkk("2026-12-01T09:00:00"))).toEqual({
      kind: "upcoming",
      days: 9,
      owedSatang: 100_000,
    });
  });

  test("within 3 days is due soon; 4 days is still upcoming", () => {
    const now = bkk("2026-12-01T09:00:00");
    expect(dueState(owe("2026-12-02"), now)).toEqual({ kind: "due_soon", days: 1, owedSatang: 100_000 });
    expect(dueState(owe("2026-12-04"), now)).toEqual({ kind: "due_soon", days: 3, owedSatang: 100_000 });
    expect(dueState(owe("2026-12-05"), now).kind).toBe("upcoming");
  });

  test("on the due date it is due today", () => {
    expect(dueState(owe("2026-12-01"), bkk("2026-12-01T09:00:00"))).toEqual({ kind: "due_today", owedSatang: 100_000 });
  });

  test("after the due date and not fully paid it is overdue by N days", () => {
    expect(dueState(owe("2026-11-28"), bkk("2026-12-01T09:00:00"))).toEqual({
      kind: "overdue",
      days: 3,
      owedSatang: 100_000,
    });
  });

  describe("days turn over at midnight Bangkok time (17:00 UTC), not midnight UTC", () => {
    const due = owe("2026-12-01");

    test("23:59:59 the night before (16:59:59 UTC) it is still due tomorrow", () => {
      expect(dueState(due, Date.parse("2026-11-30T16:59:59Z"))).toMatchObject({ kind: "due_soon", days: 1 });
    });

    test("from 00:00 Bangkok (17:00 UTC the previous UTC day) it is due today", () => {
      expect(dueState(due, Date.parse("2026-11-30T17:00:00Z")).kind).toBe("due_today");
      expect(dueState(due, Date.parse("2026-12-01T16:59:59Z")).kind).toBe("due_today");
    });

    test("from 00:00 Bangkok the next day (still Dec 1 in UTC) it is overdue by 1 day", () => {
      expect(dueState(due, Date.parse("2026-12-01T17:00:00Z"))).toMatchObject({ kind: "overdue", days: 1 });
    });

    test("day counts are calendar days, across month and year ends", () => {
      expect(dueState(owe("2027-01-02"), bkk("2026-12-31T23:30:00"))).toMatchObject({ kind: "due_soon", days: 2 });
      expect(dueState(owe("2026-02-28"), bkk("2026-03-01T00:00:00"))).toMatchObject({ kind: "overdue", days: 1 });
    });
  });

  test("a fully paid instalment is paid whatever the date, never overdue", () => {
    const now = bkk("2026-12-01T09:00:00");
    expect(dueState(owe("2026-11-01", 100_000, 100_000), now)).toEqual({ kind: "paid" });
    expect(dueState(owe("2026-12-01", 100_000, 100_000), now)).toEqual({ kind: "paid" });
    expect(dueState(owe("2027-01-01", 100_000, 100_000), now)).toEqual({ kind: "paid" });
  });

  test("a part-paid instalment still owes the rest, and is still overdue once past due", () => {
    const now = bkk("2026-12-01T09:00:00");
    expect(dueState(owe("2026-11-30", 100_000, 40_000), now)).toEqual({ kind: "overdue", days: 1, owedSatang: 60_000 });
    expect(dueState(owe("2026-12-03", 100_000, 99_999), now)).toEqual({ kind: "due_soon", days: 2, owedSatang: 1 });
  });
});

describe("dueAlert", () => {
  const now = bkk("2026-12-01T09:00:00");
  const inst = (seq: number, dueDate: string, paidSatang = 0) => ({ seq, ...owe(dueDate, 100_000, paidSatang) });

  test("no alert when nothing is due within 3 days or overdue", () => {
    expect(dueAlert([inst(1, "2026-11-01", 100_000), inst(2, "2026-12-05")], now)).toBeNull();
    expect(dueAlert([], now)).toBeNull();
  });

  test("the alert is for the most urgent instalment: the longest overdue, then due today, then the soonest", () => {
    const soon = inst(4, "2026-12-03");
    const today = inst(3, "2026-12-01");
    const overdue1 = inst(2, "2026-11-30");
    const overdue5 = inst(1, "2026-11-26", 30_000);

    expect(dueAlert([soon, today, overdue1, overdue5], now)).toEqual({
      installment: overdue5,
      state: { kind: "overdue", days: 5, owedSatang: 70_000 },
    });
    expect(dueAlert([soon, today, overdue1], now)?.installment).toBe(overdue1);
    expect(dueAlert([soon, today], now)?.installment).toBe(today);
    expect(dueAlert([inst(5, "2026-12-04"), soon], now)).toEqual({
      installment: soon,
      state: { kind: "due_soon", days: 2, owedSatang: 100_000 },
    });
  });
});

describe("daysUntilDue", () => {
  const now = bkk("2026-12-01T09:00:00");
  const within7 = (dueDate: string, paid = 0) => daysUntilDue(dueState(owe(dueDate, 100_000, paid), now), 7);

  test("due today, due soon and upcoming within the window give the days left", () => {
    expect(within7("2026-12-01")).toBe(0);
    expect(within7("2026-12-03")).toBe(2);
    expect(within7("2026-12-08")).toBe(7);
  });

  test("beyond the window, overdue or paid is null", () => {
    expect(within7("2026-12-09")).toBeNull();
    expect(within7("2026-11-30")).toBeNull();
    expect(within7("2026-12-03", 100_000)).toBeNull();
  });
});
