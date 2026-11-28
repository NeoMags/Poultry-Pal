// Dev only: creates a demo company Admin in the Auth EMULATOR with a random
// temporary password (printed once to your terminal). Refuses to run elsewhere.
import { randomBytes } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error("Refusing to run: FIREBASE_AUTH_EMULATOR_HOST is not set (emulator only).");
  process.exit(1);
}
const username = process.argv[2] || "demo-admin";
if (!/^[a-z0-9-]{3,32}$/.test(username)) {
  console.error("Username must be 3-32 chars: lowercase letters, digits, hyphens.");
  process.exit(1);
}
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || "demo-poultrypal" });
const auth = getAuth();
const password = randomBytes(9).toString("base64url");
const user = await auth.createUser({ email: `${username}@users.invalid`, password, emailVerified: true });
await auth.setCustomUserClaims(user.uid, {
  role: "admin",
  companyId: "demo-company",
  username,
  mustChangePassword: true,
  tempPasswordExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
});
console.log(`Created ${username} (company demo-company, role admin).`);
console.log(`Temporary password (valid 24 h): ${password}`);
