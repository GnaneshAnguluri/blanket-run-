# Blanket Run — Architecture, RBAC & Security Specification

## 1. Baseline Status (Stage 0)
Recorded prior to modifying code:
- Commit: `1b99916` (`main`), Node `v22.22.2` local (target runtime: Node `24` in `package.json`, `amplify.yml`, `backend/template.yaml`).
- `npm test`: **6/6 passing** (`tests/dispatch.test.ts`).
- `npm run build` (`tsc && vite build && npm run bundle`): **PASS** (`dist/` + `backend/dist/index.js` 3.1 MB).
  - Non-blocking Vite 8 warning: extensionless relative imports in `vite.config.ts`, `backend/src/service.ts`, `backend/src/domain.ts`.
- `npm run test:ui`: **Blocked** — `http://127.0.0.1:5185` reported as already in use during Playwright webServer startup (will inspect/resolve cleanly in Stage 6).
- `sam` CLI: not installed locally. `aws` CLI: access denied inside sandbox (no AWS deployment will be attempted without explicit authorization).

### Key Vulnerabilities & Gaps Identified in Baseline
1. `POST /api/signup` (`backend/src/aws.ts`): unauthenticated, sets `email_verified: "true"`, lets anyone join any existing tenant as `volunteer` (reading the full org board), races on new-tenant `coordinator` creation, and leaves orphaned Cognito users on password policy failure.
2. `POST /api/guest` (`backend/src/aws.ts`): grants `coordinator` privileges on `demo#south_delhi`, has a cold-start `UsernameExistsException` race, and `GUEST_MODE: 'true'` is hardcoded in `backend/template.yaml`.
3. `admin` and `coordinator` were treated identically in Cedar and domain checks (`["admin", "coordinator"].includes(p.role)`).
4. `view()` returned the entire tenant state (all sites, lots, needs, claims, volunteer profiles) to every authenticated user.
5. Single-site `custom:site` JWT string only; no authoritative server-side user record, multi-site assignment, invitation lifecycle, or immediate suspension/revocation enforcement.
6. Multi-group JWT handling silently picked the highest-privilege role instead of failing closed.
7. `/api/uploads/view` checked only S3 key prefix (`clean/<org>/<city>/`), not site assignment or claim ownership; JPEG re-encoding ran before auth/version/validation checks; `presign` had no role/site/claim check.
8. WebSocket API lacked `$disconnect`; DynamoDB Stream threw on non-410 WS errors and aborted later SQS surplus alerts; Open-Meteo fetch had no timeout or per-tenant isolation; invalid JSON returned `500` instead of `400`.
9. Frontend treated `403`/`500` as `Offline`, retried rejected offline queue entries every 5s, rebuilt the Leaflet map on every version bump, used async `window.open` for photos, lacked auth button busy states, and showed stale `Demo PIN 2468` after rotation.
10. Incomplete CRUD: no site update/deactivate/reactivate/archive, no lot correction/archive with history, no need cancel/history, no profile contact/displayName updates, no user/invitation management.

---

## 2. Donor Architecture Decision (ADR-001)

**Decision: Option A — Existing Collection-Point Model (No Separate Donor Role).**

| Factor | Option A (Selected) | Option B (Rejected) |
| --- | --- | --- |
| Existing model fit | Matches all 5 Cognito groups, `Site(kind="point")`, `Lot`, QR bundle labels, and invariants I-1–I-6. | Requires new `donor` group, unverified pledge staging entity, moderation, and ownership tables. |
| Inventory integrity | Physical intake is verified at the point by `point_manager` before stock enters matching. | Risk of phantom pledges corrupting matching unless isolated in a separate state machine. |
| Security & scope | Smaller attack surface; no unverified public write access to inventory data. | Adds public onboarding, PII isolation, spam/abuse controls, and extra IAM surface. |
| UX completeness | Keeps all 5 operational roles 100% complete end to end with zero dead UI. | Larger UI/API surface with higher risk of incomplete flows for a winter-relief pilot. |

**Consequences:**
- Keep the 5 human Cognito groups (`admin`, `coordinator`, `point_manager`, `shelter_staff`, `volunteer`) plus internal `system`.
- Do **not** create a `donor` Cognito group, donor UI, or partial donor APIs.
- Record optional `source` attribution text on intake/corrections when point managers log donations from individuals or drives.

---

## 3. Final Role Definitions & Permission Matrix

`system` is strictly reserved for EventBridge/internal scheduled workers (`expire`, `weather`) and is rejected on all HTTP routes.

| API Route / Operation | Unauth | `volunteer` | `shelter_staff` | `point_manager` | `coordinator` | `admin` | `system` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `POST /api/guest` (if `GuestMode=true`) | Allow (gets `volunteer`) | N/A | N/A | N/A | N/A | N/A | N/A |
| `POST /api/signup` (if `PublicVolunteerSignup=true`) | Allow (`volunteer` in public scope only) | N/A | N/A | N/A | N/A | N/A | N/A |
| `POST /api/invitations/preview` | Allow (non-PII summary) | N/A | N/A | N/A | N/A | N/A | N/A |
| `POST /api/invitations/accept` | Allow (valid token hash) | N/A | N/A | N/A | N/A | N/A | N/A |
| `GET /api/dashboard` | 401 | Scoped projection | Scoped projection | Scoped projection | Org ops projection (no audit) | Full org projection | 403 |
| `GET /api/sites` | 401 | Active minimal | Assigned + linked | Assigned + linked | Full org | Full org | 403 |
| `GET /api/matches` | 401 | Allow | 403 | 403 | Allow | Allow | 403 |
| `GET /api/users` | 401 | 403 | 403 | 403 | Non-privileged only | All users & invites | 403 |
| `GET /api/audit/verify` | 401 | 403 | 403 | 403 | **403** | **Allow** | 403 |
| `POST /api/socket` | 401 | Allow | Allow | Allow | Allow | Allow | 403 |
| `POST /api/uploads/presign` (`lot`) | 401 | 403 | 403 | Assigned point | Allow | Allow | 403 |
| `POST /api/uploads/presign` (`delivery`) | 401 | Own `En route` claim | 403 | 403 | Allow | Allow | 403 |
| `POST /api/uploads/view` | 401 | Own claim or eligible active lot | Assigned shelter deliveries | Assigned point lots | Org photos | Org photos | 403 |
| `site` (create) | 401 | 403 | 403 | 403 | Allow | Allow | 403 |
| `site_update` | 401 | 403 | 403 | 403 | Allow | Allow | 403 |
| `site_status` (`active`/`inactive`) | 401 | 403 | 403 | 403 | Allow | Allow | 403 |
| `site_status` (`archived`) | 401 | 403 | 403 | 403 | **403** | **Allow** | 403 |
| `intake` | 401 | 403 | 403 | Assigned point | Allow | Allow | 403 |
| `lot_update` (correction + reason) | 401 | 403 | 403 | Assigned point | Allow | Allow | 403 |
| `wash` | 401 | 403 | 403 | Assigned point | Allow | Allow | 403 |
| `lot_archive` (reason) | 401 | 403 | 403 | Assigned point | Allow | Allow | 403 |
| `need` (create) | 401 | 403 | Assigned shelter | 403 | Allow | Allow | 403 |
| `edit` (update qty/priority/open/notes) | 401 | 403 | Assigned shelter | 403 | Allow | Allow | 403 |
| `need_status` (`open`/`paused`/`cancelled`) | 401 | 403 | Assigned shelter | 403 | Allow | Allow | 403 |
| `rotate` (PIN) | 401 | 403 | Assigned shelter | 403 | Allow | Allow | 403 |
| `shift` (own vehicle) | 401 | Own | 403 | 403 | Own | Own | 403 |
| `claim` (`/api/claims` or `/api/action`) | 401 | Allow | 403 | 403 | Allow | Allow | 403 |
| `pickup`, `transit`, `deliver`, `extend`, `release`, `ack`, `reroute` | 401 | Own claim | 403 | 403 | Allow | Allow | 403 |
| `profile_update` (own displayName/phone/notes) | 401 | Own | Own | Own | Own | Own | 403 |
| `user_update` (displayName/phone/siteIds) | 401 | 403 | 403 | 403 | Non-privileged roles only | All users | 403 |
| `user_role` (change role) | 401 | 403 | 403 | 403 | **403** | **Allow** (not self/last admin) | 403 |
| `user_status` (`active`/`suspended`/`revoked`) | 401 | 403 | 403 | 403 | Non-privileged roles only | All (not self/last admin) | 403 |
| `invite_create` | 401 | 403 | 403 | 403 | `point_manager`/`shelter_staff`/`volunteer` (pm/staff start `pending`!) | Any role (`approved` by default) | 403 |
| `invite_status` (`approve`/`reject`/`revoke`) | 401 | 403 | 403 | 403 | `revoke` own non-privileged or `reject` volunteer only (no approve of `pending`!) | Any invite | 403 |
| `expire`, `weather` | 401 | 403 | 403 | 403 | 403 | 403 | Allow |

### Meaningful Separation of `admin` vs `coordinator`
- Only **`admin`** can: view audit logs/security events, call `/api/audit/verify`, archive sites, change user roles (`user_role`), manage `admin` or `coordinator` accounts/invitations, and approve `pending` staff invitations.
- **`coordinator`** can run day-to-day city operations (sites create/update/deactivate/reactivate, donations, needs, deliveries, analytics, non-privileged user suspension/site assignment, and inviting volunteers or requesting staff invites that require admin approval).

---

## 4. Site Assignment & Identity Model

Every authenticated user has an authoritative server-side `UserRecord` in `State.users` (DynamoDB `pk = orgId#cityCode`, `sk = users#<id>`):
- `id` (Cognito username or local profile ID)
- `scope` (`orgId#cityCode`)
- `email`, `displayName`, `phone?`
- `role: Role`
- `siteIds: string[]` (supports **multiple** assigned sites for `point_manager` and `shelter_staff`)
- `status: "invited" | "active" | "suspended" | "revoked"`
- `createdAt`, `updatedAt`, `history: HistoryEntry[]`

**Trusted identity resolution (`resolvePrincipal`):**
1. Reject if `token_use !== "id"` or missing/invalid `custom:orgId` or `custom:cityCode`.
2. Parse `cognito:groups` against the 5 known roles. **Fail closed (`403`) if 0 or >1 role groups are present** (no implicit privilege escalation).
3. Load authoritative `UserRecord` from the tenant board.
   - If present and `status !== "active"` → **`403 Account is suspended or revoked`** (immediate revocation even before JWT expires).
   - If present, effective role is `minPrivilege(jwtRole, userRecord.role)` in cloud mode (demotions take effect immediately; promotions require refreshed Cognito JWT matching `userRecord.role`).
   - `siteIds` come strictly from `userRecord.siteIds` (fallback to legacy `[custom:site]` only if no `UserRecord` exists yet).
4. Client-supplied `role`, `scope`, `orgId`, `cityCode`, `siteIds`, or `user` fields on protected requests are **never** trusted.

---

## 5. DynamoDB Single-Table Access Patterns (Zero Scans)

| `pk` | `sk` | Purpose |
| --- | --- | --- |
| `<org>#<city>` | `meta` | `{ version, low }` (optimistic lock anchor) |
| `<org>#<city>` | `sites#<id>` | `Site` (`status`, `address`, `contact`, `history`) |
| `<org>#<city>` | `lots#<id>` | `Lot` (`status`, `source`, `notes`, `history`) |
| `<org>#<city>` | `needs#<id>` | `Need` (`status`, `notes`, `hash`, `attempts`, `lock`, `history`) |
| `<org>#<city>` | `claims#<id>` | `Claim` (existing + delivery `photo`) |
| `<org>#<city>` | `profiles#<id>` | `Profile` (`vehicle`, `displayName`, `phone`, `notes`) |
| `<org>#<city>` | `events#<id>` | Immutable `AuditEvent` (`category: "ops" | "security"`) |
| `<org>#<city>` | `users#<id>` | Authoritative `UserRecord` |
| `<org>#<city>` | `invitations#<id>` | `Invitation` (stores `tokenHash` SHA-256 only, never plaintext) |
| `<org>#<city>` | `photos#<photoId>` | `PhotoRecord` (`key`, `kind`, `site`, `owner`, `lot?`, `claim?`) |
| `tenants` | `<org>#<city>` | Tenant registry for scheduled jobs |
| `receipt#<org>#<city>` | `<sha256>` | Idempotency replay receipt (TTL 24h) |
| `tickets` | `<uuid>` | One-time WS ticket (`scope`, `userId`, TTL 60s) |
| `socket#<org>#<city>` | `<connectionId>` | Active WS connection (`userId`, TTL 2h) |
| `socketmap` | `<connectionId>` | Reverse index (`scope`, TTL 2h) for O(1) `$disconnect` cleanup |
| `invites` | `<tokenHash>` | O(1) invitation token lookup (`scope`, `invitationId`, TTL) |
| `config` | `guest` | Guest sandbox password (only when `GuestMode=true`) |

No GSIs or table scans are required. Existing records without new optional fields are safely normalized by `normalizeState()`.

---

## 6. Agent Ownership Map

| Agent | Exclusive Files |
| --- | --- |
| Lead | `docs/architecture.md`, `packages/shared.ts`, `backend/src/service.ts`, `backend/src/aws.ts`, `vite.config.ts`, `playwright.config.ts`, integration |
| Agent 2 (RBAC & Projections) | `backend/src/auth.ts`, `backend/src/projections.ts` |
| Agent 3 (Domain & CRUD) | `backend/src/domain.ts` |
| Agent 5 (AWS & Storage Security) | `backend/template.yaml`, `backend/src/cognito.ts`, `backend/src/uploads.ts` |
| Agent 4 (Frontend Dashboards) | `index.html`, `frontend/api.ts`, `frontend/Map.tsx`, `frontend/style.css`, `frontend/main.tsx`, `frontend/components/*.tsx` |
| Agent 6 (Testing & QA) | `tests/dispatch.test.ts`, `tests/rbac.test.ts`, `tests/crud.test.ts`, `tests/aws-security.test.ts`, `tests/ui.spec.ts` |
