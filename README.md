# PoultryPal — Farm Management SaaS

Multi-company poultry farm management app (Next.js 15, React 19, Tailwind/shadcn, Firebase, Genkit).

> **Status: under active development.** Authentication is real (server-side sessions on Firebase Auth).
> Business data is still stored in the browser until `feature/firestore-data` lands. See `docs/`.

## Documents
- `docs/AUDIT_REPORT.md` — repository audit and roadmap
- `docs/PHASE1_AUTH_TENANCY_PLAN.md` — authentication, multi-company, Firestore plan and decisions
- `docs/server-side-authorization-plan.md` — permission matrix (approved)

## Local development (no cloud account needed)
```bash
npm ci
cp .env.example .env.local            # placeholders are emulator-safe
npm run emulators                     # terminal 1: Firebase Auth emulator on 127.0.0.1:9099
npm run seed:emulator -- demo-admin   # terminal 2: prints a one-time temporary password
npm run dev                           # http://localhost:9002
```
Sign in as `demo-admin` with the printed temporary password; you will be asked to choose a new one.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 9002 |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (and emulator integration tests when `FIREBASE_AUTH_EMULATOR_HOST` is set) |
| `npm run emulators` | Firebase emulators |

## Access model
- Accounts are created by an administrator with a **username and a temporary password** (valid 24 h).
- At first sign-in the user must set a new password. Until then the server refuses everything else.
- There is no master key and no public sign-up. The Platform Owner account (with authenticator-app
  second step) arrives in `feature/owner-console`.

## Security notes
- Never commit `.env*` files or service-account keys (`.gitignore` blocks them).
- Secrets for deployment belong in Firebase App Hosting secrets.
