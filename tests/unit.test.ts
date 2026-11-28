import { describe, it, expect } from "vitest";
import { isValidUsername, toLoginId, fromLoginId } from "@/lib/auth/username";
import { checkNewPassword } from "@/lib/auth/password-policy";
import { FailureLimiter } from "@/lib/auth/rate-limit";
import { isSameOrigin } from "@/lib/auth/origin";

describe("username", () => {
  it.each(["abc", "a-b-c", "farm-01", "a".repeat(32)])("accepts %s", (u) => expect(isValidUsername(u)).toBe(true));
  it.each(["ab", "a".repeat(33), "Abc", "a b", "a_b", "a@b", "", "ünï"])("rejects %s", (u) =>
    expect(isValidUsername(u)).toBe(false));
  it("rejects non-strings", () => {
    expect(isValidUsername(undefined)).toBe(false);
    expect(isValidUsername(123)).toBe(false);
  });
  it("round-trips the login id", () => {
    expect(toLoginId("farm-01")).toBe("farm-01@users.invalid");
    expect(fromLoginId("farm-01@users.invalid")).toBe("farm-01");
    expect(fromLoginId("x@gmail.com")).toBeNull();
    expect(fromLoginId(undefined)).toBeNull();
  });
});

describe("password policy", () => {
  const ctx = { username: "farm-01", currentPassword: "Temp-Pass-1" };
  it("accepts a good password", () => expect(checkNewPassword("c0rrect-horse-battery", ctx).ok).toBe(true));
  it("rejects short, long, username-containing, same-as-temp, common, repeated", () => {
    expect(checkNewPassword("short1", ctx).ok).toBe(false);
    expect(checkNewPassword("x".repeat(129), ctx).ok).toBe(false);
    expect(checkNewPassword("my-FARM-01-secret", ctx).ok).toBe(false);
    expect(checkNewPassword("Temp-Pass-1", ctx).ok).toBe(false);
    expect(checkNewPassword("password123", ctx).ok).toBe(false);
    expect(checkNewPassword("aaaaaaaaaaaa", ctx).ok).toBe(false);
    expect(checkNewPassword(undefined, ctx).ok).toBe(false);
  });
});

describe("FailureLimiter", () => {
  it("locks after max failures, unlocks after lock time, resets on success", () => {
    let t = 0;
    const l = new FailureLimiter({ maxFailures: 3, windowMs: 1000, lockMs: 5000 }, () => t);
    l.recordFailure("u"); l.recordFailure("u");
    expect(l.lockedFor("u")).toBe(0);
    l.recordFailure("u");
    expect(l.lockedFor("u")).toBe(5000);
    t = 5001;
    expect(l.lockedFor("u")).toBe(0);
    l.recordFailure("v"); l.recordSuccess("v"); l.recordFailure("v"); l.recordFailure("v");
    expect(l.lockedFor("v")).toBe(0);
  });
  it("forgets failures outside the window", () => {
    let t = 0;
    const l = new FailureLimiter({ maxFailures: 2, windowMs: 100, lockMs: 1000 }, () => t);
    l.recordFailure("u"); t = 200; l.recordFailure("u");
    expect(l.lockedFor("u")).toBe(0);
  });
});

describe("isSameOrigin", () => {
  const mk = (h: Record<string, string>) => new Request("http://x/api", { method: "POST", headers: h });
  it("accepts matching origin", () => expect(isSameOrigin(mk({ origin: "https://a.com", host: "a.com" }))).toBe(true));
  it("rejects other origin, missing origin, garbage", () => {
    expect(isSameOrigin(mk({ origin: "https://evil.com", host: "a.com" }))).toBe(false);
    expect(isSameOrigin(mk({ host: "a.com" }))).toBe(false);
    expect(isSameOrigin(mk({ origin: "not a url", host: "a.com" }))).toBe(false);
  });
});
