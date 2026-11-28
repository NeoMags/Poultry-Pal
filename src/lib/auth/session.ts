import { cookies } from "next/headers";
import { adminAuth } from "@/lib/firebase/admin";
import { isCompanyRole, type AuthClaims, type CompanyRole, type SessionUser } from "./roles";
import { fromLoginId } from "./username";

// Firebase Hosting / App Hosting only forwards the cookie named `__session`.
export const SESSION_COOKIE = "__session";
export const SESSION_MAX_MS = 8 * 60 * 60 * 1000; // 8 h; Firebase allows 5 min – 14 days

export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) {
    super(message);
  }
}

export function sessionCookieOptions(maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(maxAgeMs / 1000),
  };
}

/** Verify a raw session cookie value (revocation is checked). Returns null if invalid. */
export async function userFromSessionCookie(value: string | undefined): Promise<SessionUser | null> {
  if (!value) return null;
  try {
    const d = await adminAuth().verifySessionCookie(value, true);
    const c = d as unknown as AuthClaims;
    if (!isCompanyRole(c.role) || !c.companyId || c.platformOwner) return null;
    return {
      uid: d.uid,
      username: c.username ?? fromLoginId(d.email) ?? "",
      role: c.role,
      companyId: c.companyId,
      mustChangePassword: c.mustChangePassword === true,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return userFromSessionCookie(store.get(SESSION_COOKIE)?.value);
}

/**
 * Call at the top of EVERY server action / route handler that touches data.
 * Fails closed. Users who must change their password can do nothing else.
 */
export async function requireUser(opts: { roles?: CompanyRole[]; allowMustChange?: boolean } = {}): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError(401, "Not signed in.");
  if (user.mustChangePassword && !opts.allowMustChange) throw new AuthError(403, "You must change your password first.");
  if (opts.roles && !opts.roles.includes(user.role)) throw new AuthError(403, "You do not have permission to do that.");
  return user;
}
