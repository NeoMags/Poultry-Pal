// Username rules (owner-approved): 3-32 chars, lowercase letters, digits, hyphens.
// Users only ever type the username; Firebase Auth stores a non-deliverable login id.
export const USERNAME_PATTERN = /^[a-z0-9-]{3,32}$/;
export const LOGIN_DOMAIN = "users.invalid";

export function isValidUsername(value: unknown): value is string {
  return typeof value === "string" && USERNAME_PATTERN.test(value);
}

export function toLoginId(username: string): string {
  return `${username}@${LOGIN_DOMAIN}`;
}

export function fromLoginId(loginId: string | undefined): string | null {
  if (!loginId || !loginId.endsWith(`@${LOGIN_DOMAIN}`)) return null;
  const username = loginId.slice(0, -(LOGIN_DOMAIN.length + 1));
  return isValidUsername(username) ? username : null;
}
