import { describe, expect, test } from "bun:test";
import { bangkokDate } from "./dates";

describe("bangkokDate", () => {
  test("is the calendar date in Bangkok (UTC+7), not UTC", () => {
    expect(bangkokDate(Date.parse("2026-12-31T16:59:59Z"))).toBe("2026-12-31");
    expect(bangkokDate(Date.parse("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
  });
});
