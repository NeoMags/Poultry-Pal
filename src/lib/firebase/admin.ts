import { getApps, initializeApp, applicationDefault, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";

// Server-side only. Never import from a client component.
// Local dev: set FIREBASE_AUTH_EMULATOR_HOST (Admin SDK then talks to the emulator, no credentials).
// Deployed (App Hosting): Application Default Credentials; no key file is ever committed.
function app(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is not set");
  return initializeApp(
    process.env.FIREBASE_AUTH_EMULATOR_HOST
      ? { projectId }
      : { projectId, credential: applicationDefault() }
  );
}

export function adminAuth(): Auth {
  return getAuth(app());
}

/** Firebase Auth REST sign-in (password check). Returns the ID token or null. */
export async function signInWithPassword(loginId: string, password: string): Promise<string | null> {
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const key = process.env.FIREBASE_WEB_API_KEY || (emulator ? "fake-api-key" : "");
  if (!key) throw new Error("FIREBASE_WEB_API_KEY is not set");
  const base = emulator
    ? `http://${emulator}/identitytoolkit.googleapis.com`
    : "https://identitytoolkit.googleapis.com";
  const res = await fetch(`${base}/v1/accounts:signInWithPassword?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: loginId, password, returnSecureToken: true }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { idToken?: string };
  return data.idToken ?? null;
}
