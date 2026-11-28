# PoultryPal — Repository Audit & Completion Roadmap

Audit date: 2026-11-28 · Branch: `claude/finish-project` (from `main` @ 5375cac) · Status: **REPORT ONLY — no application code changed.**

Legend: **[V]** verified by running a command · **[C]** found by reading code (not executed in a browser) · **[U]** unverified / needs owner input.

---

## 1. Technology stack

| Layer | Finding |
|---|---|
| Framework | Next.js 15.5.29 (App Router, Turbopack in dev), React 19.2.1, TypeScript 5 |
| UI | Tailwind 3.4, shadcn/Radix UI, lucide-react, recharts, react-hook-form (only referenced by the stock shadcn `ui/form.tsx`; no page uses it) |
| State / data | **One React Context (`FarmContext.tsx`, 2,111 lines). All data persisted in browser `localStorage`.** No backend, no database |
| AI | Genkit 1.13 + Google AI (`gemini-2.0-flash`) via 4 server actions |
| Exports | jspdf / jspdf-autotable (PDF), xlsx (Excel) — PO, dispatch, transaction sheets only |
| Hosting target | Firebase App Hosting (`apphosting.yaml`, `maxInstances: 1`) |
| Tooling | Node 20 (`.idx/dev.nix`), npm. Audited with Node 22.23.5 / npm 10.9.9 |

Size: 114 tracked files, ~15.8k lines of app code. Biggest: `FarmContext` 2,111 · `chick-management` 1,019 · `shed-overview` 857 · `items-inventory` 799 · `feed-manager` 703.

## 2. Architecture (as it actually works)

```
Browser only
 ├─ /            login (fake)           ├─ /setup  master key (hardcoded) → localStorage
 ├─ /register    fake                   └─ /dashboard/** (19 pages, no auth gate)
 └─ FarmContext → localStorage  key = `<companyId>_poultryPal*`  (32 keys per company)
Server (only code that runs server-side)
 └─ dashboard/actions.ts → 4 Genkit flows → Gemini (or hardcoded mock if no API key)
```

Multi-company is simulated by prefixing localStorage keys; switching company does `window.location.reload()`.

## 3. Feature status

Status reflects tracing UI → context logic → persistence. "Complete" means works within the localStorage model; **nothing is shared between users or devices**.

| Module | Status | Notes |
|---|---|---|
| Login / registration / roles | **Broken (fake)** | Any input logs in. Roles are never enforced anywhere [C] |
| Language selection (EN/KN/HI) | **Missing** | Dropdown exists on login and settings; no i18n library or translations [C] |
| Company management, backup/restore | Partial | Works locally; restore has no schema validation [C] |
| Chick management, sheds, health logs | Complete (local) | Largest page; mortality decrement logic present [C] |
| Egg collection | Partial | Only logs "today"; no edit/delete/backdate [C] |
| Feed manager / feed mixes / consumption | Complete (local) | [C] |
| Item master / inventory / categories | Complete (local) | [C] |
| Suppliers, purchase orders, payments | Complete (local) | Delete gated by fake credential check (see §6) |
| Customers, dispatch, return manager | **Has logic bugs** | See §5 |
| Accounts (bank, expenses, payments, credit/debit notes) | Partial | Credit-note model questionable (see §5) |
| Staff / vehicles / attendance / leave | Complete (local) | [C] |
| Task manager | Complete (local) | [C] |
| Reports | Partial | Page exists; export only on 3 detail sheets, not the "exportable reports" in the blueprint [C] |
| AI forecasts (4 cards) | **Misleading** | See §5 |
| Dashboard trends card | **Fake data** | `egg-collection-trends-card.tsx` hardcodes May–Oct totals [C] |
| Settings → access control matrix | **Fake** | `accessControlData` is a static mock, not connected to anything [C] |
| Audit log | **Unreliable** | `addLogEntry` hardcodes user `manager@poultrypal.com` [C] |

## 4. Verification results (real commands)

| Check | Result |
|---|---|
| `npm ci` | **OK [V]** — 797 packages, 17 s. Several deprecated transitive packages |
| `npx tsc --noEmit` | **0 errors [V]** |
| `next build` | **Passes [V]** — 26 routes. But `next.config.ts` sets `typescript.ignoreBuildErrors: true` and `eslint.ignoreDuringBuilds: true`, so Next skips type/lint checks ("Skipping validation of types / linting" in output). tsc passing separately is what matters |
| Build warnings | `@opentelemetry/exporter-jaeger` not resolvable and handlebars `require.extensions` — both from Genkit transitive deps, non-blocking [V] |
| `npm run lint` | **Not usable [V]** — no ESLint config/dependency; `next lint` opens an interactive setup prompt (also deprecated in Next 16) |
| Tests | **None exist [V]** — no test files, no test runner |
| Docker | **No Dockerfile / compose [V]** — nothing to validate |
| CI/CD | **None [V]** — no `.github/`, no `firebase.json`, no `firestore.rules` |
| `.env.example` | **Missing [V]** — AI actions read `GENKIT_API_KEY` / `GOOGLE_API_KEY` but this is undocumented |
| `npm audit --omit=dev` | **58 vulns: 5 critical, 24 high, 28 moderate, 1 low [V]** |
| Runtime / browser behaviour | **Not executed.** No dev server was run and no UI was clicked; all "[C]" findings come from code reading |
| Database connectivity | N/A — there is no database |

Direct dependencies with advisories: `jspdf` (critical; fix is a major bump to 4.x), `jspdf-autotable` (high; 5.x), `xlsx` (high; **no fix on npm**), `zod` (high; no fix in range), `next` (moderate; no fix flagged), `postcss` (high), `@genkit-ai/next` (high), `genkit`/`@genkit-ai/googleai` (moderate; audit's suggested "fix" is a downgrade to 0.5.17 — **do not apply**). Note: some advisories in dev-only/transitive packages may not be reachable at runtime — [U] exploitability not assessed.

## 5. Broken / incorrect functionality

1. **Inventory is computed two conflicting ways [C].** An effect recalculates `readyStock = collected + purchased − dispatched` and `brokenStock = damaged-from-collection` whenever collections/dispatches change. But `addDispatch` also subtracts from `readyStock`, and `processReturn` adds undelivered eggs back to `readyStock` and damaged eggs to `brokenStock`. The recompute effect (it re-runs when `creditNoteData` changes, which `processReturn` triggers) then overwrites the manual adjustments, so **returned eggs are likely lost from stock**. Needs a runtime test to confirm.
2. **Customer outstanding balance ignores credit notes [C].** `customers/[id]` computes `dispatches total − payments`. Returns create credit notes but they are not subtracted, so a customer who returned goods still shows the full balance.
3. **Credit-note semantics are odd [C].** Every dispatch auto-creates a *credit note* for the full invoice amount, and recording a payment against a note **deletes the note** (`setCreditNoteData(filter…)`). That destroys history and prevents partial payments. This is an accounting-model decision for the owner.
4. **AI forecasts do not use farm data [C].** `getEggProductionForecast`, `getFeedForecast` and `getBrokenRatePrediction` send **hardcoded October 2023 sample arrays** to the model; only the health-anomaly card sends real data. With no API key all four return canned mock output that looks like a real result. Users cannot tell forecasts are fake.
5. **Dispatch invoice numbers** are derived from the count of same-day dispatches [C] — can collide if a dispatch is ever deleted; ID generation across the context uses `Date.now()` / `Math.random()` (collision-prone, non-sortable).
6. **`logPaymentForPO` chick path** calls `addChickBatch` inside a loop against a possibly stale closure; multiple chick lines in one PO may not all apply [C, needs runtime test].
7. **Logout is a plain link to `/`** and does not clear anything [C].
8. **`readyStock` can go negative** — `addDispatch` does not validate egg availability (tray availability is validated in the UI, eggs apparently not) [C].
9. **Data-loss risk:** all data lives in one browser. Clearing site data, switching device/browser, or "Forgot Password" (which wipes setup keys) loses or locks access. No export schedule or sync [C].

## 6. Security concerns

| # | Severity | Finding |
|---|---|---|
| S1 | **Critical** | Master key (value redacted; compromised) is a literal in `setup/page.tsx` **and printed in `README.md`**, in a public repo with public history. Treat as compromised; rotation does not require rewriting history |
| S2 | **Critical** | No authentication: login accepts any input; `/dashboard/**` has no guard and no `middleware.ts` |
| S3 | **Critical** | Admin email **and plaintext password** stored in `localStorage` and `console.log`-ged (`setup/page.tsx`) |
| S4 | **High** | Supplier delete / registration "admin verification" compares typed credentials to the localStorage copy — client-side only, bypassable in the browser console |
| S5 | **High** | The 4 AI server actions are callable by anyone with no auth or rate limit → API quota/cost abuse |
| S6 | **High** | Role-based access (blueprint) is not implemented; staff `role` is a free string; settings matrix is cosmetic |
| S7 | High | Dependency advisories (§4) incl. 5 critical |
| S8 | Medium | "Forgot password" wipes setup state — anyone with the browser can reset and re-run setup |
| S9 | Low | `chart.tsx` uses `dangerouslySetInnerHTML` (shadcn stock, theme CSS only — low risk) |
| S10 | Low | No security headers/CSP configured |

`docs/server-side-authorization-plan.md` (already in the repo) reaches the same conclusions and proposes Firebase Auth + session cookies + Firestore. I independently re-verified its "current state" table against the code and it is accurate. **None of that plan is implemented.**

## 7. Duplicate / unnecessary code

- Unused dependencies (0 imports in `src`) **[V by grep]**: `firebase`, `wav`, `patch-package` (no `patches/` dir), `@genkit-ai/next`, `@hookform/resolvers`, `zod` (Genkit flows import `z` from `genkit`, not `zod`). `react-hook-form` is imported only by the stock `ui/form.tsx`, so forms are effectively hand-rolled.
- 32 near-identical `useEffect` persistence lines and 32 `useState` + `parseWithFallback` lines in `FarmContext`; the context is a 2.1k-line god object.
- Large pages (500–1,000 lines) mix UI and business logic.
- Package name is `nextn` (Firebase Studio default).
- `.modified` (empty file) tracked in git.

## 8. Performance

- Any state change re-serialises that slice to localStorage; a single context value re-renders every consumer on any change [C].
- localStorage quota (~5 MB) will eventually be hit by logs/dispatch history; there is no handling of `QuotaExceededError` [C].
- First-load JS 400 kB on `/dashboard/accounts` and `/dispatch` (jspdf + xlsx in the client bundle) — candidates for dynamic import [V from build output].

## 9. Deployment readiness: **Not ready for production use**

Blockers: no real auth (S1–S4), no server-side data (multi-user impossible), no CI, no env documentation, no tests, critical dependency advisories. A single-user, single-device demo/pilot is technically possible today. Firebase App Hosting config is minimal; no secrets configured.

## 10. Prioritised roadmap

### Critical
| ID | Task | Effort* |
|---|---|---|
| C1 | Remove hardcoded master key from source and README; stop logging/storing passwords; treat key as burned | S |
| C2 | Real authentication (Firebase Auth + session cookie) and `middleware.ts` guard — Phase 1 of existing plan | M |
| C3 | Add auth check to the 4 AI server actions | S |
| C4 | Fix inventory double-accounting (single source of truth) and add a unit test; confirm bug at runtime first | M |
| C5 | Decide data strategy: server-side store vs keep localStorage (see Decision 1) | — |

### High
| ID | Task | Effort* |
|---|---|---|
| H1 | Role-based access enforced server-side; user management | M–L |
| H2 | Move data to Firestore/DB behind server actions, tenant-scoped; import path for existing localStorage data | L |
| H3 | Feed real farm data to the 3 forecast flows; label mock output clearly or remove the mock fallback | M |
| H4 | Fix customer balance (credit notes), credit-note lifecycle (no delete on payment), negative stock validation | M |
| H5 | Upgrade vulnerable deps: `jspdf`→4.x, `jspdf-autotable`→5.x (re-test PDF export); replace/sandbox `xlsx` (no fix) | M |
| H6 | Add ESLint config, a test runner, and tests for stock/accounting logic | M |
| H7 | CI (typecheck + build + tests) and `.env.example` | S |

### Medium
| ID | Task |
|---|---|
| M1 | Turn off `ignoreBuildErrors` / `ignoreDuringBuilds` once lint is configured |
| M2 | Split `FarmContext` by domain; extract business logic from 500–1,000 line pages |
| M3 | Real audit log (actual user, server-side) |
| M4 | Replace fake dashboard trend chart with real data |
| M5 | Implement i18n (EN/KN/HI) or remove the selector |
| M6 | Reports module: the exportable hen/egg/expense/earnings reports promised in the blueprint |
| M7 | Egg collection edit/backdate; collision-safe IDs |

### Low
| ID | Task |
|---|---|
| L1 | Remove unused deps and `.modified`; rename package from `nextn` |
| L2 | Dynamic-import jspdf/xlsx to cut bundle size |
| L3 | Security headers/CSP; Dockerfile only if non-Firebase hosting is chosen |
| L4 | Rewrite README (setup, env vars, scripts) without the git tutorial |

\*S = hours, M = days, L = 1–2+ weeks. Rough judgement, not measured.

## 11. Decisions needed from the owner before implementation

1. **Data store:** adopt Firestore (fits Firebase hosting; existing plan) or another store, or stay localStorage for single-user use?
2. **Single company vs true multi-tenant** (UI currently supports several companies per browser).
3. **Is there live data in browsers today** that must be migrated? If yes, export it from the browser *before* any change touching storage keys.
4. **Accounting model:** should dispatches create receivables (invoice) rather than credit notes? Can payments be partial?
5. **Permission matrix** — approve or edit the proposal in `docs/server-side-authorization-plan.md` §4.
6. **First admin & registration:** invite-only or self-registration?
7. **Do you still use the leaked master key anywhere else?** If so, change it there.
8. Where is the app currently deployed (Firebase App Hosting URL), if anywhere? Not discoverable from the repo.

## 12. Not verified

No browser/runtime testing; no Gemini calls (no API key); no deployment or Firebase project inspected; exploitability of dependency advisories not assessed; findings marked [C] should be reproduced before fixing.

---

## 13. Owner decisions (recorded 2026-11-28)

| # | Decision |
|---|---|
| 1 | **Data store:** server-side cloud database, shared by multiple clients. `localStorage` is no longer the system of record. |
| 2 | **Live data:** none in use today, so no localStorage migration is required. |
| 3 | **Tenancy:** multi-company (true multi-tenant). Every query must be scoped by a server-verified `companyId`. |
| 4 | **Accounting:** a dispatch creates a **receivable** and a **credit note**; **partial payments are allowed**. Payments must reduce the outstanding amount without deleting the note or invoice history. |
| 5 | Report committed and pushed to `claude/finish-project`. Implementation work will use separate branches. |

Still open: permission matrix approval (§11.5), first-admin and registration policy (§11.6), whether the old master key is used elsewhere (§11.7), and the exact database choice (Firestore is the proposal, since it fits Firebase hosting; not yet confirmed).
