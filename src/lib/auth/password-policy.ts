// Minimum viable password policy. Extend the deny-list or add a breached-password
// check later; keep the rules shown to users in sync with this file.
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

const COMMON = new Set([
  "password", "password1", "password123", "1234567890", "12345678910",
  "qwertyuiop", "qwerty12345", "iloveyou12", "welcome123", "admin12345",
  "letmein1234", "abcdefghij", "poultrypal", "poultrypal1", "changeme123",
]);

export interface PasswordCheck {
  ok: boolean;
  reason?: string;
}

export function checkNewPassword(
  newPassword: unknown,
  ctx: { username: string; currentPassword: string }
): PasswordCheck {
  if (typeof newPassword !== "string") return { ok: false, reason: "Password is required." };
  if (newPassword.length < MIN_PASSWORD_LENGTH)
    return { ok: false, reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  if (newPassword.length > MAX_PASSWORD_LENGTH)
    return { ok: false, reason: `Password must be at most ${MAX_PASSWORD_LENGTH} characters.` };
  const lower = newPassword.toLowerCase();
  if (lower.includes(ctx.username)) return { ok: false, reason: "Password must not contain your username." };
  if (newPassword === ctx.currentPassword)
    return { ok: false, reason: "New password must be different from the temporary password." };
  if (COMMON.has(lower)) return { ok: false, reason: "That password is too common." };
  if (/^(.)\1+$/.test(newPassword)) return { ok: false, reason: "Password is too simple." };
  return { ok: true };
}
