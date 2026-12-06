import { describe, expect, test } from "bun:test";
import { formatSatang } from "./money";

describe("formatSatang", () => {
  test("formats satang as Thai baht with grouping and two decimals", () => {
    expect(formatSatang(123450)).toBe("฿1,234.50");
  });

  test("keeps sub-baht amounts and zero exact", () => {
    expect(formatSatang(0)).toBe("฿0.00");
    expect(formatSatang(5)).toBe("฿0.05");
    expect(formatSatang(99)).toBe("฿0.99");
  });

  test("groups large amounts", () => {
    expect(formatSatang(100_000_000_00)).toBe("฿100,000,000.00");
  });

  test("shows negative amounts with a leading minus", () => {
    expect(formatSatang(-150)).toBe("-฿1.50");
  });

  test("rejects non-integer satang, since money is always whole satang", () => {
    expect(() => formatSatang(12.5)).toThrow();
    expect(() => formatSatang(Number.NaN)).toThrow();
  });
});
