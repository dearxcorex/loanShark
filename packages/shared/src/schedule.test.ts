import { describe, expect, test } from "bun:test";
import { type LoanTerms, loanTermsError, planLoan } from "./schedule.ts";

const baht = (n: number) => n * 100;

const terms = (overrides: Partial<LoanTerms> = {}): LoanTerms => ({
  principalSatang: baht(10_000),
  interestBp: 0,
  interestPeriod: "month",
  frequency: "monthly",
  installmentCount: 3,
  startDate: "2026-01-15",
  ...overrides,
});

describe("planLoan", () => {
  test("zero interest: instalments round up to whole baht, the last taking what is left", () => {
    const plan = planLoan(terms());

    expect(plan.totalInterestSatang).toBe(0);
    expect(plan.totalSatang).toBe(baht(10_000));
    expect(plan.installments).toEqual([
      { seq: 1, dueDate: "2026-02-15", amountSatang: baht(3_334) },
      { seq: 2, dueDate: "2026-03-15", amountSatang: baht(3_334) },
      { seq: 3, dueDate: "2026-04-15", amountSatang: baht(3_332) },
    ]);
  });

  test("5,000 at 7%/month over 30 daily instalments: 5,350 / 30 = 178.33 rounds up to 179, the last is 159", () => {
    const plan = planLoan(terms({ principalSatang: baht(5_000), interestBp: 700, frequency: "daily", installmentCount: 30 }));

    expect(plan.totalSatang).toBe(baht(5_350));
    const amounts = plan.installments.map((i) => i.amountSatang);
    expect(amounts.slice(0, 29).every((a) => a === baht(179))).toBe(true);
    expect(amounts[29]).toBe(baht(159));
  });

  test("when rounding up would leave nothing for the last instalment, instalments round down instead", () => {
    // 100 / 30 = 3.33: rounding up gives 4 × 29 = 116 > 100, so it is 3 × 29 and a last of 13.
    const plan = planLoan(terms({ principalSatang: baht(100), frequency: "daily", installmentCount: 30 }));

    const amounts = plan.installments.map((i) => i.amountSatang);
    expect(amounts.slice(0, 29).every((a) => a === baht(3))).toBe(true);
    expect(amounts[29]).toBe(baht(13));
  });

  describe("flat interest = principal × rate × duration in the interest period", () => {
    const interest = (overrides: Partial<LoanTerms>) => planLoan(terms(overrides)).totalInterestSatang;

    test("monthly rate over monthly instalments: 2%/month × 6 months", () => {
      expect(interest({ interestBp: 200, installmentCount: 6 })).toBe(baht(1_200));
    });

    test("yearly rate over monthly instalments: 12%/year × 6 months is half a year", () => {
      expect(interest({ interestBp: 1_200, interestPeriod: "year", installmentCount: 6 })).toBe(baht(600));
    });

    test("monthly rate over daily instalments: a month counts as 30 days", () => {
      expect(interest({ interestBp: 300, frequency: "daily", installmentCount: 20 })).toBe(baht(200));
    });

    test("yearly rate over weekly instalments: a year counts as 365 days, rounded to whole satang", () => {
      // 10,000 × 10% × 28/365 = 76.7123… baht
      expect(interest({ interestBp: 1_000, interestPeriod: "year", frequency: "weekly", installmentCount: 4 })).toBe(7_671);
    });

    test("half a satang rounds up", () => {
      expect(interest({ principalSatang: 50, interestBp: 100, installmentCount: 1 })).toBe(1);
    });

    test("interest is added to the total and spread over the instalments", () => {
      const plan = planLoan(terms({ interestBp: 200, installmentCount: 6 }));

      expect(plan.totalSatang).toBe(baht(11_200));
      expect(plan.installments.map((i) => i.amountSatang)).toEqual([
        baht(1_867),
        baht(1_867),
        baht(1_867),
        baht(1_867),
        baht(1_867),
        baht(1_865),
      ]);
    });
  });

  test("a total under one baht per instalment is split in satang instead", () => {
    const plan = planLoan(terms({ principalSatang: 250, installmentCount: 3 }));

    expect(plan.installments.map((i) => i.amountSatang)).toEqual([84, 84, 82]);
  });

  test("property: for any terms, instalments are positive and sum to principal + interest", () => {
    const random = seededRandom(20261207);
    const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)] as T;
    const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

    for (let run = 0; run < 2_000; run++) {
      const installmentCount = pick([1, 2, 3, 7, 12, int(1, 400)]);
      const t = terms({
        principalSatang: pick([installmentCount, int(installmentCount, 10_000), int(1, 100_000_000_00)]),
        interestBp: pick([0, int(0, 3_000), int(0, 100_000)]),
        interestPeriod: pick(["month", "year"] as const),
        frequency: pick(["daily", "weekly", "monthly"] as const),
        installmentCount,
        startDate: `20${int(24, 40)}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`,
      });

      const plan = planLoan(t);
      const sum = plan.installments.reduce((acc, i) => acc + i.amountSatang, 0);

      expect(plan.installments).toHaveLength(installmentCount);
      expect(sum).toBe(plan.totalSatang);
      expect(plan.totalSatang).toBe(t.principalSatang + plan.totalInterestSatang);
      expect(plan.installments.every((i) => Number.isSafeInteger(i.amountSatang) && i.amountSatang > 0)).toBe(true);
      expect(plan.installments.map((i) => i.dueDate)).toEqual(plan.installments.map((i) => i.dueDate).sort());
    }
  });

  test("daily instalments fall on consecutive days, across month and leap-day boundaries", () => {
    const plan = planLoan(terms({ frequency: "daily", installmentCount: 3, startDate: "2028-02-27" }));

    expect(plan.installments.map((i) => i.dueDate)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
  });

  test("weekly instalments fall every 7 days, across a year boundary", () => {
    const plan = planLoan(terms({ frequency: "weekly", installmentCount: 3, startDate: "2026-12-20" }));

    expect(plan.installments.map((i) => i.dueDate)).toEqual(["2026-12-27", "2027-01-03", "2027-01-10"]);
  });

  describe("monthly due dates keep the start day, using the month's last day when it is missing", () => {
    const dueDates = (startDate: string, installmentCount: number) =>
      planLoan(terms({ startDate, installmentCount })).installments.map((i) => i.dueDate);

    test("anchor 31 → Feb 28 → Mar 31 → Apr 30", () => {
      expect(dueDates("2026-12-31", 4)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    });

    test("leap year: anchor 31 → Feb 29", () => {
      expect(dueDates("2027-12-31", 3)).toEqual(["2028-01-31", "2028-02-29", "2028-03-31"]);
    });

    test("anchor 29 from a leap day steps a year to Feb 28", () => {
      expect(dueDates("2028-02-29", 12).at(-1)).toBe("2029-02-28");
    });
  });
});

describe("loanTermsError", () => {
  test("valid terms have no error", () => {
    expect(loanTermsError(terms())).toBeNull();
  });

  test.each([
    [{ principalSatang: 0 }, "invalid_principal"],
    [{ principalSatang: -100 }, "invalid_principal"],
    [{ principalSatang: 100.5 }, "invalid_principal"],
    [{ principalSatang: 100_000_000_00 + 1 }, "invalid_principal"],
    [{ installmentCount: 0 }, "invalid_installment_count"],
    [{ installmentCount: 1.5 }, "invalid_installment_count"],
    [{ installmentCount: 1_001 }, "invalid_installment_count"],
    [{ interestBp: -1 }, "invalid_interest"],
    [{ interestBp: 0.5 }, "invalid_interest"],
    [{ interestBp: 100_001 }, "invalid_interest"],
    [{ startDate: "2026-02-30" }, "invalid_start_date"],
    [{ startDate: "2026-2-3" }, "invalid_start_date"],
    [{ startDate: "" }, "invalid_start_date"],
  ] as const)("%o → %s", (overrides, code) => {
    expect(loanTermsError(terms(overrides))).toBe(code);
  });

  test("the largest allowed loan still has an exact, safe-integer total", () => {
    const plan = planLoan(terms({ principalSatang: 100_000_000_00, interestBp: 100_000, installmentCount: 1_000 }));

    expect(plan.totalInterestSatang).toBe(100_000_000_00 * 10 * 1_000);
    expect(Number.isSafeInteger(plan.totalSatang)).toBe(true);
  });

  test("planLoan refuses invalid terms", () => {
    expect(() => planLoan(terms({ installmentCount: 0 }))).toThrow(RangeError);
  });
});

/** Deterministic PRNG (mulberry32), so a failing property run can be reproduced. */
function seededRandom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
