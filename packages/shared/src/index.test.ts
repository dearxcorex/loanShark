import { describe, expect, test } from "bun:test";
import { API_BASE_PATH, APP_TIMEZONE } from "./index";

describe("shared constants", () => {
  test("app runs on Bangkok time", () => {
    expect(APP_TIMEZONE).toBe("Asia/Bangkok");
  });

  test("API lives under /api", () => {
    expect(API_BASE_PATH).toBe("/api");
  });
});
