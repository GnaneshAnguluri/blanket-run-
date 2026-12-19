# Blanket Run

Coordinate winter donations across hubs, shelters and volunteer vehicles. A volunteer reserves a labelled bag. When demand drops during a run, the surplus stays with its carrier until they accept a split, redirect the whole load or confirm a physical return.

## Run the local demo

Use Node.js 24 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the printed local URL. Leave the VITE variables unset for local mode. Use **Switch profile** in a second browser window for a different volunteer. The Vite development server grants demo users administrator rights and stores synthetic Delhi data in `.local/board.json`. Keep it on localhost and use fictional data only. To reset, stop the server, move that file aside and clear site data.

1. Open **Intake**, create 20 good blankets in bundles of 10 and print the QR labels. Try a second lot marked **Needs wash**.
2. In **My route**, select Car, claim a 10-blanket bundle for Asha Night Shelter, confirm the pickup and start delivery.
3. Under **Shelters**, change Asha's blanket total to 4. Review the impact, save and return to **My route**. Split six units to Savera Home.
4. Confirm each leg with the original local seed PIN `2468`. For new or rotated PINs, save the one-time display. If lost, rotate the PIN in Shelters.
5. Open **Audit log** and download the snapshot. Run **Verify → 20 volunteers** to compete for a separate test bundle, simulate a demand reduction and check reconciliation. The lab uses the local HTTP API, not AWS.
6. To demonstrate AWS open-source integration locally, show the Cedar policy in `backend/src/service.ts` and run the authorization test. For a cloud demo show the corresponding DynamoDB records after a real claim. Keep credentials and personal information out of recordings.

## Tests and packaging

```sh
npm test
npm run test:ui
npm run build
```

The Playwright suite starts a separate Vite server on port 5185 and uses installed Chrome. Run with cloud variables unset. The build type-checks the app, produces the SPA and service worker in `dist/`, bundles the Lambda handler and Cedar WASM in `backend/dist/`, and verifies that the packaged handler imports.

## AWS setup

The stack is defined in [backend/template.yaml](backend/template.yaml). It has not been deployed or validated against a live account here. Check costs, AWS account permissions and region before provisioning. This template includes recurring jobs, point-in-time recovery, logs and tracing.

With configured AWS CLI and SAM CLI, after the root build:

```sh
cd backend
sam validate --lint --region ap-south-1
sam deploy --guided --stack-name blanket-run-dev --region ap-south-1 --resolve-s3
```

Use the exact frontend origin, without a trailing slash, for AllowedOrigin. The default is http://localhost:5173. Use a separate test stack for demo data. Configure these public client settings in a root `.env.local` or Amplify Hosting environment variables and restart or rebuild.

| Variable | Stack output |
| --- | --- |
| VITE_API_URL | ApiUrl |
| VITE_POOL_ID | UserPool |
| VITE_CLIENT_ID | ClientId |
| VITE_WS_URL | WebSocket |

Never place AWS access keys in frontend variables. Connect the desired branch to Amplify Hosting using the root `amplify.yml`. Add an SPA rewrite for extensionless routes to `/index.html`. Use the Amplify origin in the stack when hosting there.

In Cognito create an invited user with a temporary password, set **custom:orgId** and **custom:cityCode** to letters, digits, underscores or hyphens, and assign the **admin** group. Enter both temporary and new passwords on first login. Cloud boards start empty. Create a hub under Intake and two shelters under Shelters using **Add site**. Note the site IDs in the dropdowns. Add stock and needs as above. For additional users, assign one group each. Set **custom:site** to the matching site ID for point_manager or shelter_staff. Other groups are volunteer and coordinator. Subscribe an operations mailbox to the AlertTopic if alerts are desired.

For cleanup, empty the stack's photo bucket and remove the test stack via SAM. Check remaining Amplify resources and CloudWatch logs separately.

## Implementation and boundaries

- React, TypeScript, Vite, Leaflet, IndexedDB and a production service worker. English with partial Hindi field translations. Straight-line distances use site coordinates. Map tiles and external directions need connectivity.
- Cognito SRP, API Gateway JWT authorization, Cedar WASM role and tenant policy plus domain checks for site and owner. HTTP reads use GET /api/dashboard, /api/matches and /api/audit/verify. POST /api/claims reserves stock. POST /api/action handles other transitions by op. Writes include a board version and Idempotency-Key.
- One DynamoDB partition per organization and city. The service computes counters from claims, writes changed rows, a conditional board version and a replay receipt in one transaction. Six audit checks run before commits. A board-wide version can reject unrelated concurrent edits. Full-board reads, single-function IAM and the 100-action transaction ceiling target small pilots. No large-fanout worker or sharded analytics store.
- DynamoDB Streams send WebSocket invalidations using one-time tickets. Five-second polling provides fallback. EventBridge schedules expiry, audits and Open-Meteo daily minimum updates. SQS delays unacknowledged surplus notifications to an operations SNS topic. Private S3 photo uploads use signed URLs and server-side JPEG re-encoding. Raw and processed images expire after 30 days.
- Offline pickup, transit, return and intake use FIFO replay. Stale versions pause for review and manual re-entry. Full offline sign-in, automatic conflict merging, unattended drop-offs, QR scanning, advanced analytics, LocalStack integration, CI deployment and multi-city scale-out are outside this build. A PIN is shown only at creation or rotation. Cloud end-to-end tests are still required.

## Credits

Built with Codex assistance. AWS SDK for JavaScript, AWS Amplify and Cedar are Apache-2.0 projects. React, Vite, Playwright, Leaflet, Lucide, qrcode.react, idb-keyval, Zod, jpeg-js, Workbox and other packages retain their respective licenses as recorded in package-lock.json and package distributions. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Weather data from [Open-Meteo](https://open-meteo.com/). Locations and people in the bundled demonstration are fictional.
