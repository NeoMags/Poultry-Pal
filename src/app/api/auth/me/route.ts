import type { NextRequest } from "next/server";
import { SESSION_COOKIE, userFromSessionCookie } from "@/lib/auth/session";
import { json } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  const user = await userFromSessionCookie(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return json({ error: "Not signed in." }, 401);
  return json({
    username: user.username,
    role: user.role,
    companyId: user.companyId,
    mustChangePassword: user.mustChangePassword,
  });
}
