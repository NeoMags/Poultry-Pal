# Phase 1 Plan — Authentication, Multi-Company Tenancy, Cloud Database

Status: **PROPOSED — awaiting owner approval. No application code written yet.**
Branch: `feature/auth-and-cloud-database` · Supersedes §5 of `docs/server-side-authorization-plan.md` where they differ.
Tags: **[Decided]** by owner · **[Proposed]** by me · **[Verify]** must be checked against current official docs before building.

## 1. Owner decisions in force
- **[Decided]** Cloud database: **Firestore**; no localStorage as system of record. No live data to migrate.
- **[Decided]** Multi-company; each company's data fully isolated.
- **[Decided]** Dispatch creates a **receivable and a credit note**; **partial payments** allowed.
- **[Decided]** Role/permission table in `server-side-authorization-plan.md` §4 approved.
- **[Decided]** **No master key.** No public sign-up to a dashboard.

## 2. People and how they get in

| Who | Created by | First login | Normal login |
|---|---|---|---|
| **Platform Owner** (you) | One-time local bootstrap script (§4.1) | username + password → set new password | username + password → **6-digit authenticator code** |
| **Client company Admin** | Owner, directly, **or** owner approves a client's registration request | temp password → forced new password | username + password |
| **Company employees** (Manager, Accounts, Shed Supervisor, Staff, Driver, Delivery) | Company Admin, directly, **or** Admin approves an employee's join request | temp password → forced new password | username + password |

Rules for temp passwords **[Proposed]**: generated server-side, shown **once** to the creator, never stored or logged in plaintext, expire after **24 h** if unused **[Decided]**, server refuses every data request until the password is changed (not only the UI). Users only ever type a **username**.

## 3. Flows

**A. Owner onboards a client directly**: Owner console → New client (company name, plan, subscription end, admin name) → system creates company + Admin user + temp password (shown once) → owner hands it to the client.

**B. Client self-registration request**: public form (company name, contact name, phone/email, chosen plan, payment reference) → stored as `registrationRequests/{id}` with status `pending`, **no account exists** → owner reviews, confirms payment (manually, outside the app, at first) → **Approve** (sets username + temp password) or **Reject**. Request form is rate-limited and bot-protected.

**C. Employee onboarding**: Admin → New user (name, role) → username + temp password, or Admin approves a join request (requester enters the company's **company code**; Admin picks role, sets username and temp password).

**D. Password recovery** (no email/SMS): an authorised person issues a new temp password. Owner resets Admins; Admins reset their employees; nobody resets an equal or higher role or themselves. Every reset is audited.

## 4. Design

### 4.1 Authentication **[Proposed]**
- **Firebase Authentication (email/password)** is the credential store. Username is mapped to a non-deliverable login id, e.g. `<username>@users.invalid`. **[Verify]** Firebase accepts this address format.
- **Sessions:** server verifies the sign-in, then issues an **HttpOnly, Secure, SameSite** session cookie; every request is checked server-side. `middleware.ts` is a UX gate only.
- **Authorization data:** Firebase **custom claims** `{ role, companyId, mustChangePassword }`, set only by server code.
- **Owner second factor — TOTP authenticator app.** I could not find your "Inspector app" in past chats, so this assumes a standard authenticator app (Google Authenticator etc.). **[Decided]** Google Authenticator (standard TOTP, 6 digits).
  - Implementation choice: Firebase's built-in TOTP MFA may require upgrading to Identity Platform **[Verify]**. Proposed instead: app-level TOTP (`otplib`), secret stored encrypted server-side, code verified on the server, session cookie issued **only after** the code passes; one-time recovery codes; attempt limits and lockout.
- **Owner bootstrap (replaces master key):** a one-time command run locally by you with a Firebase service account (`npm run bootstrap-owner`). Creates the owner, prints the authenticator setup QR once, and **refuses to run if an owner already exists**. No secret is ever in the source or the browser.
- Login: generic errors ("Username or password is incorrect"), per-username and per-IP rate limiting, lockout after repeated failures.

### 4.2 Firestore model (all money as integer paise)
```
platform/owner                       { uid, totp (encrypted), recoveryHashes, createdAt }
usernames/{username}                 { uid, companyId }           // global uniqueness
companies/{cid}                      { name, code, plan, status, subscriptionEnd, createdAt }
companies/{cid}/members/{uid}        { username, displayName, role, status, mustChangePassword, tempExpiresAt }
companies/{cid}/<module>/{id}        suppliers, customers, purchaseOrders, dispatches, receivables,
                                     payments, creditNotes, debitNotes, stockLedger, sheds, chickBatches, ...
registrationRequests/{id}            { kind: client|employee, companyId?, details, plan?, paymentRef?, status }
auditLogs/{id}                       { companyId, uid, role, action, entity, at }   // server-written only
```
Tenant isolation: every query scoped by `companyId` taken from the **verified claim, never from client input**. Firestore Security Rules mirror the permission matrix (defence in depth) and are tested with the emulator, including cross-company denial.

### 4.3 Accounting model **[Proposed — confirm in Phase 3]**
- Dispatch → **receivable** (open amount) **+ credit note** record, as you decided.
- Payments are **allocations** against receivables; open amount = amount − sum(allocations) − applied credit notes. **Partial payments allowed. Nothing is deleted** when paid (fixes audit finding §5.3).
- Stock changes move to an **append-only stock ledger** (single source of truth), replacing the conflicting recompute (fixes §5.1).
- Writes that change money or stock use **Firestore transactions + idempotency keys**.

### 4.4 Subscriptions **[Decided: manual payment now, gateway later]**
Default plans **[Decided]**: **Demo, Starter, Business, Elite**. They are stored as data (`platform/plans/{planId}`: name, price, billing period, limits, enabled), **not hardcoded**, and the Platform Owner edits them in **Owner → Settings → Plans**. Until you set real values, prices and limits are **placeholders** (marked `TBD`), so no real amounts appear anywhere.
Phase 1 is **manual**: client picks a plan and pays outside the app, owner verifies and approves. Companies carry `plan`, `status` (active/suspended/expired) and `subscriptionEnd`; expired/suspended companies are refused server-side. A payment gateway can be added later, only if you want it.

## 5. Bounded work breakdown (each on its own branch, merged only after tests pass)

| Branch | Scope | Exit criteria |
|---|---|---|
| `feature/auth-foundation` | Firebase Admin SDK, env vars, remove master key + localStorage credentials + password logging, login, session cookie, `middleware.ts`, forced password change, rate limits, `.env.example` | Unauthenticated request to any `/dashboard` route or server action is rejected; no credential in source/localStorage |
| `feature/owner-console` | Owner bootstrap script, TOTP login, create/suspend clients, registration-request approval | Owner can't log in without a valid code; bootstrap refuses to run twice |
| `feature/company-users` | Admin user management, employee join requests, role enforcement, reset flows, audit log | Non-Admin can't create/delete users via UI **or** direct call |
| `feature/firestore-data` | Repo layer + Security Rules + emulator tests; migrate modules one by one (suppliers → customers → inventory → … → accounts last) | Data survives browser clearing; company A cannot read/write company B |
| `feature/accounting-and-stock` | Receivables, partial payments, credit notes, stock ledger, negative-stock guard + unit tests | Tests for the §5 bugs in the audit pass |
| `feature/ai-and-hardening` | Real farm data into forecasts, auth + rate limit on AI actions, dependency upgrades, CI, ESLint | Typecheck + lint + tests green in CI |

Each stage: small commits, targeted tests after every change, docs updated. No breaking removal of existing features.

## 6. Inputs only you can provide (blocking)
1. **Firebase project** (create in the Firebase console, enable **Authentication → Email/Password** and **Firestore**). App Hosting and server-side Admin SDK usage may require the **Blaze (pay-as-you-go)** plan **[Verify]** — a billing decision for you. Send me the **project ID only**; never paste keys or service-account JSON into chat.
2. **Service-account key / secrets** go into Firebase App Hosting secrets and your local `.env.local`, never into git.
3. **Subscription plans**: names, prices, limits (e.g. number of users/sheds).
4. **Confirm TOTP assumption** (§4.1) or describe the Inspector app's second step.
5. **Username rules** **[Decided]** 3–32 chars, lowercase letters/digits/hyphens, globally unique; temp password expiry 24 h.

## 7. Risks
- Without email/SMS, recovery depends on admins following an identity check (social-engineering risk) — mitigated by audit logs and role limits.
- Firestore is non-relational; accounting integrity relies on transactions and the ledger design above.
- Firebase cost depends on usage and plan **[Verify current pricing]**; not estimated here.
- Not verified: Firebase API details, pricing, `.invalid` email acceptance, TOTP/Identity Platform requirement.


## 8. Decisions recorded 2026-11-29
Google Authenticator for the owner second step · default plans Demo/Starter/Business/Elite, editable by the owner, placeholder values · manual payment first, gateway later · usernames 3–32 lowercase letters/digits/hyphens · temporary password expires after **24 h** · Firebase project: **not yet available** — searching the owner's account; if none exists, a project must be created (see conversation) before `feature/auth-foundation` can be tested against real Firebase. Local development can proceed against the Firebase **Emulator Suite** without a project.

## 9. Progress — `feature/auth-foundation` (2026-11-29)
**Done and verified against the Firebase Auth emulator (no cloud project yet):** username → login-id mapping; server-side login with generic errors; HttpOnly `__session` cookie (revocation-checked); forced password change (old sessions revoked); 24 h temporary-password expiry; per-username and per-IP lockout; same-origin (CSRF) check; `requireUser()`; middleware gate; AI actions restricted to Admin/Manager/Shed Supervisor; master key, localStorage credentials, password logging and the fake setup/register/forgot-password logic removed.
**Tests:** 20 unit + 6 emulator integration (`npm test`), plus a live HTTP smoke test against `next start`. `tsc` clean, `next build` passes.
**Known limits:** lockout counters are in memory (per instance; moves to Firestore later) · supplier-delete Admin check is a UI guard until data moves server-side · browser UI (visual) not exercised · Firestore emulator not yet tried · platform-owner login deliberately refuses until `feature/owner-console` · no production Firebase project yet (project quota reached).
