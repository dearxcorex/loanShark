import { describe, expect, test } from "bun:test";
import { formatPhone, normalizePhone } from "./phone.ts";

describe("normalizePhone", () => {
  test("keeps a plain 10-digit Thai mobile number", () => {
    expect(normalizePhone("0812345678")).toBe("0812345678");
  });

  test("strips spaces, dashes and dots people type", () => {
    expect(normalizePhone(" 081-234 5678 ")).toBe("0812345678");
    expect(normalizePhone("081.234.5678")).toBe("0812345678");
  });

  test("turns the +66 country code into a leading 0", () => {
    expect(normalizePhone("+66 81 234 5678")).toBe("0812345678");
    expect(normalizePhone("66812345678")).toBe("0812345678");
  });

  test("rejects anything that is not a Thai mobile number", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("021234567")).toBeNull(); // Bangkok landline
    expect(normalizePhone("08123456789")).toBeNull();
    expect(normalizePhone("081234567a")).toBeNull();
  });
});

describe("formatPhone", () => {
  test("groups a stored number the way Thais write it", () => {
    expect(formatPhone("0812345678")).toBe("081-234-5678");
  });

  test("leaves anything that is not a normalised mobile untouched", () => {
    expect(formatPhone("12345")).toBe("12345");
  });
});
