import { describe, expect, test } from "bun:test";
import { paymentPunctuality } from "./punctuality.ts";

/** Bangkok noon on a calendar date, as epoch ms. */
const at = (date: string) => Date.parse(`${date}T12:00:00+07:00`);

const row = (id: number, dueDate: string, paidSatang: number, status: "unpaid" | "partial" | "paid" | "closed") => ({
  id,
  dueDate,
  amountSatang: 100_000,
  paidSatang,
  status,
});

describe("paymentPunctuality", () => {
  test("an instalment is paid on the day the payment that cleared it was transferred", () => {
    const { timing } = paymentPunctuality(
      [row(1, "2027-01-10", 100_000, "paid")],
      [
        { installmentId: 1, amountSatang: 40_000, transferredAtMs: at("2027-01-08") },
        { installmentId: 1, amountSatang: 60_000, transferredAtMs: at("2027-01-13") },
      ],
      at("2027-02-01"),
    );
    expect(timing.get(1)).toEqual({ paidOn: "2027-01-13", daysLate: 3 });
  });

  test("paying on or before the due date is on time", () => {
    const { timing, stats } = paymentPunctuality(
      [row(1, "2027-01-10", 100_000, "paid"), row(2, "2027-01-11", 100_000, "paid")],
      [
        { installmentId: 1, amountSatang: 100_000, transferredAtMs: at("2027-01-05") },
        { installmentId: 2, amountSatang: 100_000, transferredAtMs: at("2027-01-11") },
      ],
      at("2027-02-01"),
    );
    expect(timing.get(1)?.daysLate).toBe(0);
    expect(timing.get(2)?.daysLate).toBe(0);
    expect(stats).toMatchObject({ onTimeCount: 2, lateCount: 0, averageDaysLate: 0, maxDaysLate: 0 });
  });

  test("the paid day follows the Bangkok calendar, not UTC", () => {
    // 2027-01-11 00:30 in Bangkok is still 2027-01-10 in UTC.
    const { timing } = paymentPunctuality(
      [row(1, "2027-01-10", 100_000, "paid")],
      [{ installmentId: 1, amountSatang: 100_000, transferredAtMs: Date.parse("2027-01-11T00:30:00+07:00") }],
      at("2027-02-01"),
    );
    expect(timing.get(1)).toEqual({ paidOn: "2027-01-11", daysLate: 1 });
  });

  test("events arrive in any order", () => {
    const { timing } = paymentPunctuality(
      [row(1, "2027-01-10", 100_000, "paid")],
      [
        { installmentId: 1, amountSatang: 60_000, transferredAtMs: at("2027-01-15") },
        { installmentId: 1, amountSatang: 40_000, transferredAtMs: at("2027-01-09") },
      ],
      at("2027-02-01"),
    );
    expect(timing.get(1)?.paidOn).toBe("2027-01-15");
  });

  test("summarises on-time, late and currently overdue instalments", () => {
    const { stats, timing } = paymentPunctuality(
      [
        row(1, "2027-01-01", 100_000, "paid"), // on time
        row(2, "2027-01-02", 100_000, "paid"), // 2 days late
        row(3, "2027-01-03", 100_000, "paid"), // 5 days late
        row(4, "2027-01-04", 30_000, "partial"), // overdue 6 days on 2027-01-10
        row(5, "2027-01-08", 0, "unpaid"), // overdue 2 days
        row(6, "2027-01-10", 0, "unpaid"), // due today: not overdue
        row(7, "2027-01-20", 0, "closed"), // closed: ignored
      ],
      [
        { installmentId: 1, amountSatang: 100_000, transferredAtMs: at("2027-01-01") },
        { installmentId: 2, amountSatang: 100_000, transferredAtMs: at("2027-01-04") },
        { installmentId: 3, amountSatang: 100_000, transferredAtMs: at("2027-01-08") },
        { installmentId: 4, amountSatang: 30_000, transferredAtMs: at("2027-01-08") },
      ],
      at("2027-01-10"),
    );
    expect(stats).toEqual({
      onTimeCount: 1,
      lateCount: 2,
      averageDaysLate: 3.5,
      maxDaysLate: 5,
      overdueCount: 2,
      maxOverdueDays: 6,
    });
    expect(timing.has(4)).toBe(false);
    expect(timing.has(7)).toBe(false);
  });

  test("one payment covering several instalments: each is judged against its own due date", () => {
    // A single transfer on 2027-01-05 pays instalments 1–3 and part of 4.
    const paidOn = at("2027-01-05");
    const { timing, stats } = paymentPunctuality(
      [
        row(1, "2027-01-01", 100_000, "paid"),
        row(2, "2027-01-05", 100_000, "paid"),
        row(3, "2027-01-09", 100_000, "paid"),
        row(4, "2027-01-13", 50_000, "partial"),
      ],
      [1, 2, 3].map((id) => ({ installmentId: id, amountSatang: 100_000, transferredAtMs: paidOn })).concat([
        { installmentId: 4, amountSatang: 50_000, transferredAtMs: paidOn },
      ]),
      at("2027-01-06"),
    );
    expect(timing.get(1)).toEqual({ paidOn: "2027-01-05", daysLate: 4 });
    expect(timing.get(2)).toEqual({ paidOn: "2027-01-05", daysLate: 0 });
    expect(timing.get(3)).toEqual({ paidOn: "2027-01-05", daysLate: 0 });
    expect(timing.has(4)).toBe(false);
    expect(stats).toMatchObject({ onTimeCount: 2, lateCount: 1, maxDaysLate: 4, overdueCount: 0 });
  });

  test("a paid instalment with no recorded payment has no timing and is not counted", () => {
    const { timing, stats } = paymentPunctuality([row(1, "2027-01-10", 100_000, "paid")], [], at("2027-02-01"));
    expect(timing.size).toBe(0);
    expect(stats).toMatchObject({ onTimeCount: 0, lateCount: 0 });
  });

  test("nothing paid or due yet gives zeroes", () => {
    const { stats } = paymentPunctuality([row(1, "2027-03-01", 0, "unpaid")], [], at("2027-01-01"));
    expect(stats).toEqual({
      onTimeCount: 0,
      lateCount: 0,
      averageDaysLate: 0,
      maxDaysLate: 0,
      overdueCount: 0,
      maxOverdueDays: 0,
    });
  });
});
