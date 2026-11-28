import type { NextRequest } from "next/server";
import { adminAuth, signInWithPassword } from "@/lib/firebase/admin";
import { isValidUsername, toLoginId } from "@/lib/auth/username";
import { isCompanyRole, type AuthClaims } from "@/lib/auth/roles";
import { SESSION_COOKIE, SESSION_MAX_MS, sessionCookieOptions } from "@/lib/auth/session";
import { ipLimiter, userLimiter } from "@/lib/auth/rate-limit";
import { isSameOrigin } from "@/lib/auth/origin";
import { clientIp, json } from "@/lib/auth/http";

const BAD_CREDENTIALS = "Username or password is incorrect.";

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return json({ error: "Forbidden." }, 403);

  let body: { username?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: BAD_CREDENTIALS }, 400);
  }
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isValidUsername(username) || password.length === 0 || password.length > 128) {
    return json({ error: BAD_CREDENTIALS }, 401);
  }

  const ip = clientIp(req);
  if (userLimiter.lockedFor(username) > 0 || ipLimiter.lockedFor(ip) > 0) {
    return json({ error: "Too many attempts. Try again later." }, 429);
  }

  const fail = () => {
    userLimiter.recordFailure(username);
    ipLimiter.recordFailure(ip);
    return json({ error: BAD_CREDENTIALS }, 401);
  };

  try {
    const idToken = await signInWithPassword(toLoginId(username), password);
    if (!idToken) return fail();

    const auth = adminAuth();
    const { uid } = await auth.verifyIdToken(idToken);
    const user = await auth.getUser(uid);
    const claims = (user.customClaims ?? {}) as AuthClaims;

    // Accounts without company claims, disabled accounts: same generic answer.
    if (user.disabled || !isCompanyRole(claims.role) || !claims.companyId) return fail();

    // Platform Owner needs the authenticator step, which is built in
    // feature/owner-console. Fail closed until then.
    if (claims.platformOwner) return json({ error: "Owner sign-in is not available yet." }, 403);

    if (claims.mustChangePassword && claims.tempPasswordExpiresAt && Date.now() > claims.tempPasswordExpiresAt) {
      return json({ error: "Your temporary password has expired. Ask your administrator to issue a new one." }, 403);
    }

    userLimiter.recordSuccess(username);
    const cookie = await auth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_MS });
    const res = json({ ok: true, mustChangePassword: claims.mustChangePassword === true, role: claims.role });
    res.cookies.set(SESSION_COOKIE, cookie, sessionCookieOptions(SESSION_MAX_MS));
    return res;
  } catch (e) {
    console.error("login failed", e instanceof Error ? e.message : "unknown error");
    return json({ error: "Sign-in is temporarily unavailable." }, 503);
  }
}
