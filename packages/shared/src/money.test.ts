import { describe, expect, test } from "bun:test";
import { formatSatang, parseBaht, parsePercentToBp, satangToBahtInput } from "./money";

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

describe("parseBaht", () => {
  test("reads what people type for an amount of baht, as satang", () => {
    expect(parseBaht("10000")).toBe(1_000_000);
    expect(parseBaht(" 1,234.5 ")).toBe(123_450);
    expect(parseBaht("0.05")).toBe(5);
    expect(parseBaht("฿99.99")).toBe(9_999);
  });

  test("rejects anything that is not a plain amount with at most two decimals", () => {
    for (const input of ["", "abc", "1.234", "-5", "1e3", "1.2.3", ".", "12,34a"]) {
      expect(parseBaht(input)).toBeNull();
    }
  });
});

describe("parsePercentToBp", () => {
  test("reads a percentage as basis points", () => {
    expect(parsePercentToBp("2")).toBe(200);
    expect(parsePercentToBp("1.5")).toBe(150);
    expect(parsePercentToBp("0.25")).toBe(25);
    expect(parsePercentToBp("0")).toBe(0);
    expect(parsePercentToBp(" 12% ")).toBe(1_200);
  });

  test("rejects negatives, junk, and more than two decimals", () => {
    for (const input of ["", "-1", "x", "1.005"]) {
      expect(parsePercentToBp(input)).toBeNull();
    }
  });
});

describe("satangToBahtInput", () => {
  test("pre-fills a baht input that parseBaht reads back exactly", () => {
    expect(satangToBahtInput(123450)).toBe("1234.50");
    expect(satangToBahtInput(5)).toBe("0.05");
    for (const satang of [1, 99, 100_000, 123_456_789]) expect(parseBaht(satangToBahtInput(satang))).toBe(satang);
  });
});
