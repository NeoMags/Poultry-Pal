import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/auth/origin";
import { json } from "@/lib/auth/http";

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return json({ error: "Forbidden." }, 403);
  const res = json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
