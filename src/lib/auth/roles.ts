// Company roles (blueprint). The Platform Owner is NOT a company role: it is a
// separate claim (`platformOwner`) and always requires a second factor.
export const COMPANY_ROLES = [
  "admin",
  "manager",
  "accounts",
  "shed-supervisor",
  "staff",
  "driver",
  "delivery",
] as const;
export type CompanyRole = (typeof COMPANY_ROLES)[number];

export function isCompanyRole(value: unknown): value is CompanyRole {
  return typeof value === "string" && (COMPANY_ROLES as readonly string[]).includes(value);
}

/** Custom claims set by trusted server code only. */
export interface AuthClaims {
  role?: CompanyRole;
  companyId?: string;
  username?: string;
  mustChangePassword?: boolean;
  /** epoch ms; a temporary password is unusable after this time */
  tempPasswordExpiresAt?: number;
  platformOwner?: boolean;
}

export interface SessionUser {
  uid: string;
  username: string;
  role: CompanyRole;
  companyId: string;
  mustChangePassword: boolean;
}
