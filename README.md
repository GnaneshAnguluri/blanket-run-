# Blanket Run

Coordinate winter donations across hubs, shelters, and volunteer vehicles with strict role-based access control, multi-site scoping, invitation-based onboarding, and conservation invariants.

See [docs/architecture.md](docs/architecture.md) for the complete architecture specification, role-permission matrix, Donor ADR-001 (Option A — collection-point model, no separate donor role), DynamoDB access patterns, and security rules.

## Run the local demo

Use Node.js 24 (tested locally on Node 22 as well) and npm from the repository root:

```sh
npm ci
npm run dev
```

Open `http://localhost:5173/`. Leave the `VITE_*` variables unset for local mode. Synthetic South Delhi data is stored in `.local/board.json`. To reset, stop the server, remove `.local/board.json`, and clear site data.

Local mode uses the exact same Cedar WASM policies, role-specific projections, multi-site checks, and account-status enforcement as AWS Lambda. Use **Switch profile** (or a second browser window) to test each role:

| Demo profile | Role | Assigned sites |
| --- | --- | --- |
| `Karthik` | `admin` | Org-wide + Users/Invites/Audit/Archive |
| `Ananya` | `coordinator` | Org-wide ops (no Audit, role change, or site archive) |
| `Vikram` | `point_manager` | Hauz Khas Hub (`0`), Green Park Depot (`2`) |
| `Meera` | `shelter_staff` | Asha Night Shelter (`3`), Savera Home (`6`) |
| `Dev`, `Mira`, `Ria` | `volunteer` | Own profile and claims |
| `SuspendedUser` | `volunteer` (`suspended`) | Immediately blocked (`403`) |

Seeded shelter requests `N0`–`N5` use demo handover PIN **`2468`** until rotated.

## Tests and packaging

```sh
npm test
npm run test:ui
npm run build
```

- `npm test`: runs all unit, RBAC matrix, cross-tenant/cross-site/ownership isolation, CRUD lifecycle, mocked Cognito/S3 security, and dispatch regression tests (`tests/*.test.ts`).
- `npm run test:ui`: Playwright E2E suite against installed Chrome (`tests/ui.spec.ts`), covering role journeys, direct URL restrictions, offline pickup/reconnect sync, PIN delivery, concurrency lab, and mobile `390px` layout.
- `npm run build`: runs `tsc`, builds the Vite SPA + service worker into `dist/`, bundles the Lambda handler and Cedar WASM into `backend/dist/`, and verifies the packaged entrypoint imports.

## AWS setup

The SAM template is [backend/template.yaml](backend/template.yaml). It has **not** been deployed or validated against a live AWS account in this environment. Check costs, permissions, and region before deploying.

```sh
npm run build
cd backend
sam validate --lint --region ap-south-1
sam deploy --guided --stack-name blanket-run-dev --region ap-south-1 --resolve-s3
```

### Template parameters
| Parameter | Default | Description |
| --- | --- | --- |
| `AllowedOrigins` | `http://localhost:5173` | Comma-delimited frontend origins for HTTP API and S3 CORS |
| `GuestMode` | `false` | Enables `POST /api/guest` (grants `volunteer` sandbox role on `demo#south_delhi`) |
| `PublicVolunteerSignup` | `false` | Enables `POST /api/signup` (creates `volunteer` only inside `PublicScope`) |
| `PublicScope` | `demo#south_delhi` | Fixed org/city scope for public volunteer registration |

### Frontend environment variables
| Variable | Source |
| --- | --- |
| `VITE_API_URL` | Stack output `ApiUrl` |
| `VITE_POOL_ID` | Stack output `UserPool` |
| `VITE_CLIENT_ID` | Stack output `ClientId` |
| `VITE_WS_URL` | Stack output `WebSocket` |
| `VITE_PUBLIC_SIGNUP` | Set `true` only when `PublicVolunteerSignup=true` |

Never place AWS access keys in frontend variables. Connect your branch to Amplify Hosting using the root [amplify.yml](amplify.yml) and add an SPA rewrite for extensionless routes to `/index.html`.

### First administrator & onboarding
In Cognito, create the first invited administrator with a permanent/temporary password, `custom:orgId`, and `custom:cityCode`, and add them to the **`admin`** group only (multi-group tokens fail closed with `403`). Once signed in, use **Users & Invites** to invite coordinators, point managers, shelter staff, and volunteers with one-time hashed invitation tokens (`/api/invitations/preview`, `/api/invitations/accept`). Coordinator invites for `point_manager` and `shelter_staff` start `pending` and require `admin` approval before acceptance.

## Security & architectural highlights
- **Distinct `admin` vs `coordinator` privileges** enforced in Cedar WASM ([backend/src/auth.ts](backend/src/auth.ts)) and domain checks ([backend/src/domain.ts](backend/src/domain.ts)).
- **Role-specific data projections** ([backend/src/projections.ts](backend/src/projections.ts)) with server-computed `_stock` / `_demand` summaries; PIN hashes, invitation token hashes, audit logs, and other volunteers' private claims are never leaked.
- **Immediate suspension & demotion floor** via authoritative server-side `UserRecord` plus Cognito group sync / disable / global sign-out.
- **Non-destructive CRUD** with actor/timestamp/reason/before->after history on sites, lots, needs, users, and invitations.
- **Private S3 photo uploads** ([backend/src/uploads.ts](backend/src/uploads.ts)) with role/site/claim checks, short-lived signed URLs (max 300s), server-side JPEG re-encoding after auth/version validation, raw upload cleanup, versioning, and HTTPS-only bucket policy.
- **Resilient AWS runtime** ([backend/src/aws.ts](backend/src/aws.ts)): WebSocket `$connect`/`$disconnect` with O(1) reverse map, DynamoDB Stream & SQS partial batch failure handling, Open-Meteo timeout + per-tenant error isolation, and `400` responses for malformed JSON.

## Credits

Built with AWS SDK for JavaScript, AWS Amplify, Cedar, React, TypeScript, Vite, Playwright, Leaflet, Lucide, qrcode.react, idb-keyval, Zod, jpeg-js, and Workbox. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Weather data from [Open-Meteo](https://open-meteo.com/). Bundled demonstration locations and people are fictional.
