import type { NextRequest } from "next/server";
import { adminAuth, signInWithPassword } from "@/lib/firebase/admin";
import { toLoginId } from "@/lib/auth/username";
import { checkNewPassword } from "@/lib/auth/password-policy";
import { SESSION_COOKIE, userFromSessionCookie } from "@/lib/auth/session";
import { userLimiter } from "@/lib/auth/rate-limit";
import { isSameOrigin } from "@/lib/auth/origin";
import { json } from "@/lib/auth/http";
import type { AuthClaims } from "@/lib/auth/roles";

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return json({ error: "Forbidden." }, 403);

  const user = await userFromSessionCookie(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return json({ error: "Not signed in." }, 401);

  let body: { currentPassword?: unknown; newPassword?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const check = checkNewPassword(body.newPassword, { username: user.username, currentPassword });
  if (!check.ok) return json({ error: check.reason }, 400);

  const key = `pw:${user.uid}`;
  if (userLimiter.lockedFor(key) > 0) return json({ error: "Too many attempts. Try again later." }, 429);

  try {
    // Re-verify the current password (proves the person at the keyboard knows it).
    const ok = await signInWithPassword(toLoginId(user.username), currentPassword);
    if (!ok) {
      userLimiter.recordFailure(key);
      return json({ error: "Current password is incorrect." }, 401);
    }
    userLimiter.recordSuccess(key);

    const auth = adminAuth();
    const existing = ((await auth.getUser(user.uid)).customClaims ?? {}) as AuthClaims & Record<string, unknown>;
    delete existing.mustChangePassword;
    delete existing.tempPasswordExpiresAt;
    await auth.updateUser(user.uid, { password: body.newPassword as string });
    await auth.setCustomUserClaims(user.uid, existing);
    await auth.revokeRefreshTokens(user.uid); // ends every existing session, including this one

    const res = json({ ok: true });
    res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  } catch (e) {
    console.error("change-password failed", e instanceof Error ? e.message : "unknown error");
    return json({ error: "Could not change password. Try again." }, 503);
  }
}
