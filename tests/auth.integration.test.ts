// Runs only when the Auth emulator is up: FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npm test
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";

const emulator = !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
process.env.FIREBASE_PROJECT_ID ||= "demo-poultrypal";

const d = emulator ? describe : describe.skip;

const post = (path: string, body: unknown, cookie?: string) =>
  new NextRequest(`http://localhost:9002${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:9002",
      host: "localhost:9002",
      ...(cookie ? { cookie: `__session=${cookie}` } : {}),
    },
    body: JSON.stringify(body),
  });
const sessionOf = (res: Response) => /__session=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1];

d("auth flow against the emulator", () => {
  let adminAuth: typeof import("@/lib/firebase/admin").adminAuth;
  let login: typeof import("@/app/api/auth/login/route").POST;
  let me: typeof import("@/app/api/auth/me/route").GET;
  let change: typeof import("@/app/api/auth/change-password/route").POST;
  const tag = randomBytes(3).toString("hex");
  const mk = async (name: string, claims: Record<string, unknown>, password = `Tmp-${randomBytes(6).toString("hex")}`) => {
    const u = await adminAuth().createUser({ email: `${name}@users.invalid`, password });
    await adminAuth().setCustomUserClaims(u.uid, { username: name, ...claims });
    return { uid: u.uid, username: name, password };
  };

  beforeAll(async () => {
    ({ adminAuth } = await import("@/lib/firebase/admin"));
    ({ POST: login } = await import("@/app/api/auth/login/route"));
    ({ GET: me } = await import("@/app/api/auth/me/route"));
    ({ POST: change } = await import("@/app/api/auth/change-password/route"));
  });

  it("temp-password user: login -> forced change -> old session dead -> new password works", async () => {
    const u = await mk(`emp-${tag}`, { role: "staff", companyId: "c1", mustChangePassword: true, tempPasswordExpiresAt: Date.now() + 60_000 });
    const r = await login(post("/api/auth/login", { username: u.username, password: u.password }));
    expect(r.status).toBe(200);
    expect((await r.json()).mustChangePassword).toBe(true);
    const cookie = sessionOf(r)!;
    expect(cookie).toBeTruthy();
    expect(r.headers.get("set-cookie")).toMatch(/HttpOnly/i);

    const meRes = await me(new NextRequest("http://localhost:9002/api/auth/me", { headers: { cookie: `__session=${cookie}` } }));
    expect(meRes.status).toBe(200);
    expect((await meRes.json()).role).toBe("staff");

    const newPw = `Fresh-${randomBytes(8).toString("hex")}`;
    expect((await change(post("/api/auth/change-password", { currentPassword: "wrong-password-1", newPassword: newPw }, cookie))).status).toBe(401);
    expect((await change(post("/api/auth/change-password", { currentPassword: u.password, newPassword: "short" }, cookie))).status).toBe(400);
    const ok = await change(post("/api/auth/change-password", { currentPassword: u.password, newPassword: newPw }, cookie));
    expect(ok.status).toBe(200);

    // revoked: the old session cookie no longer works
    const after = await me(new NextRequest("http://localhost:9002/api/auth/me", { headers: { cookie: `__session=${cookie}` } }));
    expect(after.status).toBe(401);
    // old password is dead, new one works and no longer requires a change
    expect((await login(post("/api/auth/login", { username: u.username, password: u.password }))).status).toBe(401);
    const again = await login(post("/api/auth/login", { username: u.username, password: newPw }));
    expect(again.status).toBe(200);
    expect((await again.json()).mustChangePassword).toBe(false);
  });

  it("wrong password and unknown user give the same generic 401", async () => {
    const u = await mk(`adm-${tag}`, { role: "admin", companyId: "c1" });
    const a = await login(post("/api/auth/login", { username: u.username, password: "definitely-wrong" }));
    const b = await login(post("/api/auth/login", { username: `nobody-${tag}`, password: "definitely-wrong" }));
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual(await b.json());
  });

  it("expired temporary password is refused (no session cookie)", async () => {
    const u = await mk(`exp-${tag}`, { role: "staff", companyId: "c1", mustChangePassword: true, tempPasswordExpiresAt: Date.now() - 1000 });
    const r = await login(post("/api/auth/login", { username: u.username, password: u.password }));
    expect(r.status).toBe(403);
    expect(sessionOf(r)).toBeFalsy();
  });

  it("accounts without company claims, disabled accounts and platform owners get no session", async () => {
    const noClaims = await mk(`nc-${tag}`, {});
    expect((await login(post("/api/auth/login", { username: noClaims.username, password: noClaims.password }))).status).toBe(401);

    const dis = await mk(`dis-${tag}`, { role: "staff", companyId: "c1" });
    await adminAuth().updateUser(dis.uid, { disabled: true });
    expect((await login(post("/api/auth/login", { username: dis.username, password: dis.password }))).status).toBe(401);

    const owner = await mk(`own-${tag}`, { role: "admin", companyId: "c1", platformOwner: true });
    const r = await login(post("/api/auth/login", { username: owner.username, password: owner.password }));
    expect(r.status).toBe(403);
    expect(sessionOf(r)).toBeFalsy();
  });

  it("locks the username after 5 failures, even for the right password", async () => {
    const u = await mk(`lock-${tag}`, { role: "staff", companyId: "c1" });
    for (let i = 0; i < 5; i++) await login(post("/api/auth/login", { username: u.username, password: "bad-password-x" }));
    const r = await login(post("/api/auth/login", { username: u.username, password: u.password }));
    expect(r.status).toBe(429);
  });

  it("refuses cross-origin POST and tampered cookies", async () => {
    const bad = new NextRequest("http://localhost:9002/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example", host: "localhost:9002" },
      body: JSON.stringify({ username: "abc", password: "x" }),
    });
    expect((await login(bad)).status).toBe(403);
    const forged = await me(new NextRequest("http://localhost:9002/api/auth/me", { headers: { cookie: "__session=not.a.real.cookie" } }));
    expect(forged.status).toBe(401);
  });
});
