import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import {
  AdminDeleteUserCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  type Claim,
  type Invitation,
  type Person,
  type Role,
  type State,
  active,
  audit,
  isOpenNeed,
  normalizeState,
  roles,
  userSiteIds,
} from "../../packages/shared.ts";
import { Problem, hash, id as makeId, safeEqualHex, seed } from "./domain.ts";
import {
  assertPhotoAccess,
  assertSiteAccess,
  authorize,
  parseCognitoGroups,
  resolvePrincipalFromJwt,
} from "./auth.ts";
import {
  type DB,
  type Receipt,
  acceptInvitationByToken,
  previewInvitationByToken,
  request,
  sweep,
} from "./service.ts";
import {
  DEMO_USERS,
  GUEST_SCOPE,
  createCognitoUserSafely,
  ensureDemoIdentity,
  ensureGuestIdentity,
  isReservedUsername,
  publicVolunteerSignup,
  setCognitoUserEnabled,
  syncCognitoUserRole,
  validatePasswordStrength,
  validateUsername,
} from "./cognito.ts";
import {
  deleteRawPhoto,
  presignPhotoUpload,
  presignPhotoView,
  reencodePhotoToClean,
  validateRawKeyOwnership,
} from "./uploads.ts";
import { OpenMeteoClient } from "./weather/client.ts";
import { DynamoWeatherStore } from "./weather/dynamo-store.ts";
import {
  handleWeatherConfig,
  handleWeatherGet,
  handleWeatherRefresh,
  loadWeatherMatchContext,
} from "./weather/http.ts";
import { refreshOrgWeather } from "./weather/persistence.ts";
import { listPublicCollectionCentres } from "./public.ts";

const env = process.env;
const TableName = env.TABLE!;
const Bucket = env.BUCKET!;
const PublicScope = env.PUBLIC_SCOPE || GUEST_SCOPE;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const s3 = new S3Client({});
const sns = new SNSClient({});
const sqs = new SQSClient({});
const cognito = new CognitoIdentityProviderClient({});
const weatherClient = new OpenMeteoClient();
let cachedWeatherStore: DynamoWeatherStore | undefined;
function getWeatherStore(): DynamoWeatherStore {
  if (!cachedWeatherStore) {
    cachedWeatherStore = new DynamoWeatherStore(ddb, TableName);
  }
  return cachedWeatherStore;
}

const ttl = (sec: number) => Math.floor(Date.now() / 1000) + sec;
const key = (pk: string, sk: string) => ({ pk, sk });

const fields = [
  "sites",
  "lots",
  "needs",
  "profiles",
  "users",
  "invitations",
  "photos",
  "claims",
  "events",
] as const;

type TxItems = NonNullable<
  ConstructorParameters<typeof TransactWriteCommand>[0]["TransactItems"]
>;

function parseJsonBody(
  raw: unknown,
  isBase64Encoded = false,
): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") throw new Problem("Invalid JSON body", 400);
  const text = isBase64Encoded
    ? Buffer.from(raw, "base64").toString("utf8")
    : raw;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Problem("JSON body must be an object", 400);
    }
    return parsed as Record<string, unknown>;
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem("Invalid JSON body", 400);
  }
}

async function rows(pk: string) {
  const items: Record<string, any>[] = [];
  let cursor: Record<string, any> | undefined;
  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName,
        ConsistentRead: true,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": pk },
        ExclusiveStartKey: cursor,
      }),
    );
    items.push(...(result.Items || []));
    cursor = result.LastEvaluatedKey;
  } while (cursor);
  return items;
}

const SCOPE_PART_RE = /^[\w-]{1,60}$/;

function logError(context: string, err: unknown, requestId?: string): void {
  const e = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number; requestId?: string };
  } | null;
  console.error(
    JSON.stringify({
      context,
      error: e?.name || "Unknown",
      ...(err instanceof Problem
        ? { message: err.message, status: err.status }
        : { status: e?.$metadata?.httpStatusCode }),
      code: e?.Code,
      requestId: requestId || e?.$metadata?.requestId,
    }),
  );
}

function buildDiffTx(old: State, next: State): TxItems {
  const tx: TxItems = [
    {
      Put: {
        TableName,
        Item: { ...key(next.scope, "meta"), version: next.version, low: next.low },
        ConditionExpression: "attribute_not_exists(pk) OR #v = :v",
        ExpressionAttributeNames: { "#v": "version" },
        ExpressionAttributeValues: { ":v": old.version },
      },
    },
  ];
  if (next.sites.length > old.sites.length) {
    tx.push({
      Put: {
        TableName,
        Item: { ...key("tenants", next.scope), scope: next.scope },
      },
    });
  }
  const prevInvitations = new Map(old.invitations.map((x) => [x.id, x]));
  for (const field of fields) {
    const prev = new Map(old[field].map((x) => [x.id, JSON.stringify(x)]));
    for (const data of next[field]) {
      if (prev.get(data.id) !== JSON.stringify(data)) {
        tx.push({
          Put: {
            TableName,
            Item: { ...key(next.scope, field + "#" + data.id), data, field },
          },
        });
        if (field === "invitations" && !prevInvitations.has(data.id)) {
          const inv = data as Invitation;
          if (inv.tokenHash) {
            tx.push({
              Put: {
                TableName,
                Item: {
                  ...key("invites", inv.tokenHash),
                  scope: next.scope,
                  invitationId: inv.id,
                  ttl: Math.floor(inv.expiresAt / 1000),
                },
                ConditionExpression: "attribute_not_exists(pk)",
              },
            });
          }
        }
      }
    }
  }
  return tx;
}

const db: DB = {
  async read(scope) {
    const s = seed(scope, false);
    const meta = await ddb.send(
      new GetCommand({
        TableName,
        Key: key(scope, "meta"),
        ConsistentRead: true,
      }),
    );
    if (!meta.Item) return s;
    s.version = Number(meta.Item.version ?? 0);
    s.low = meta.Item.low;
    const records = await rows(scope);
    if (Number(records.find((x) => x.sk === "meta")?.version ?? 0) !== s.version) {
      throw new Problem("Board updated. Retry.");
    }
    const raw: Partial<State> & { scope: string } = {
      scope,
      version: s.version,
      low: s.low,
    };
    for (const f of fields) {
      (raw[f] as unknown[]) = records
        .filter((x) => x.field === f)
        .map((x) => x.data);
    }
    const normalized = normalizeState(raw);
    normalized.events.sort((a, b) => b.time - a.time);
    return normalized;
  },

  async receipt(scope, k) {
    const item = (
      await ddb.send(
        new GetCommand({
          TableName,
          Key: key("receipt#" + scope, k),
          ConsistentRead: true,
        }),
      )
    ).Item;
    if (!item) return undefined;
    if (
      item.ttl !== undefined &&
      Number(item.ttl) <= Math.floor(Date.now() / 1000)
    ) {
      return undefined;
    }
    return item.receipt as Receipt | undefined;
  },

  async write(old, s, k, receipt) {
    const tx = buildDiffTx(old, s);
    tx.push({
      Put: {
        TableName,
        Item: { ...key("receipt#" + s.scope, k), receipt, ttl: ttl(86400) },
        ConditionExpression: "attribute_not_exists(pk)",
      },
    });
    if (tx.length > 100) {
      throw new Problem("Too many changed records for one transaction", 422);
    }
    try {
      await ddb.send(new TransactWriteCommand({ TransactItems: tx }));
    } catch (e: any) {
      if (e?.name === "TransactionCanceledException") {
        throw new Problem("Concurrent update. Refresh before trying again.");
      }
      throw e;
    }
  },

  async writeStateOnly(old, s) {
    const tx = buildDiffTx(old, s);
    if (tx.length > 100) {
      throw new Problem("Too many changed records for one transaction", 422);
    }
    try {
      await ddb.send(new TransactWriteCommand({ TransactItems: tx }));
    } catch (e: any) {
      if (e?.name === "TransactionCanceledException") {
        throw new Problem("Concurrent update. Refresh before trying again.");
      }
      throw e;
    }
  },

  async getInvite(tokenHash) {
    const res = await ddb.send(
      new GetCommand({
        TableName,
        Key: key("invites", tokenHash),
        ConsistentRead: true,
      }),
    );
    if (!res.Item) return undefined;
    return {
      scope: String(res.Item.scope),
      invitationId: String(res.Item.invitationId),
      ttl: typeof res.Item.ttl === "number" ? res.Item.ttl : undefined,
    };
  },
};

async function getOrCreateConfigPassword(sk: string): Promise<string> {
  const cfg = await ddb.send(
    new GetCommand({
      TableName,
      Key: key("config", sk),
      ConsistentRead: true,
    }),
  );
  let password = cfg.Item?.password as string | undefined;
  if (!password) {
    password =
      "Br!" +
      Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString(
        "base64url",
      ) +
      "9aA";
    try {
      await ddb.send(
        new PutCommand({
          TableName,
          Item: { ...key("config", sk), password },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
    } catch (e: any) {
      if (e?.name !== "ConditionalCheckFailedException") throw e;
      const again = await ddb.send(
        new GetCommand({
          TableName,
          Key: key("config", sk),
          ConsistentRead: true,
        }),
      );
      password = again.Item?.password as string;
    }
  }
  return password;
}

async function seedGuestBoardIfMissing(): Promise<void> {
  const existing = await ddb.send(
    new GetCommand({
      TableName,
      Key: key(GUEST_SCOPE, "meta"),
      ConsistentRead: true,
    }),
  );
  if (existing.Item) return;
  const initial = seed(GUEST_SCOPE, true);
  initial.version = 1;
  const tx: TxItems = [
    {
      Put: {
        TableName,
        Item: { ...key(GUEST_SCOPE, "meta"), version: 1, low: initial.low },
        ConditionExpression: "attribute_not_exists(pk)",
      },
    },
    {
      Put: {
        TableName,
        Item: { ...key("tenants", GUEST_SCOPE), scope: GUEST_SCOPE },
      },
    },
  ];
  for (const field of fields) {
    for (const data of initial[field]) {
      tx.push({
        Put: {
          TableName,
          Item: { ...key(GUEST_SCOPE, field + "#" + data.id), data, field },
        },
      });
    }
  }
  try {
    await ddb.send(new TransactWriteCommand({ TransactItems: tx }));
  } catch (e: any) {
    if (e?.name !== "TransactionCanceledException") throw e;
  }
}

async function ensureDemoUserRecord(
  role: Role,
  username: string,
): Promise<string[]> {
  const existing = await ddb.send(
    new GetCommand({
      TableName,
      Key: key(GUEST_SCOPE, "users#" + username),
      ConsistentRead: true,
    }),
  );
  if (existing.Item?.data) {
    const existingSites = Array.isArray(existing.Item.data.siteIds)
      ? (existing.Item.data.siteIds as string[])
      : [];
    return existingSites;
  }
  let siteIds: string[] = [];
  if (role === "point_manager" || role === "shelter_staff") {
    const expectedKind = role === "point_manager" ? "point" : "shelter";
    const board = await db.read(GUEST_SCOPE);
    const preferred =
      role === "point_manager" ? ["0", "2"] : ["3", "6"];
    const matching = board.sites.filter(
      (x) => x.kind === expectedKind && x.status === "active",
    );
    const chosen = matching
      .filter((x) => preferred.includes(x.id))
      .map((x) => x.id);
    siteIds = chosen.length ? chosen : matching.slice(0, 2).map((x) => x.id);
  }
  const now = Date.now();
  const displayName =
    "Demo " +
    role
      .split("_")
      .map((p) => p[0].toUpperCase() + p.slice(1))
      .join(" ");
  try {
    await ddb.send(
      new PutCommand({
        TableName,
        Item: {
          ...key(GUEST_SCOPE, "users#" + username),
          field: "users",
          data: {
            scope: GUEST_SCOPE,
            id: username,
            role,
            status: "active",
            siteIds,
            email: `${username}@blanketrun.local`,
            displayName,
            createdAt: now,
            updatedAt: now,
            history: [],
          },
        },
        ConditionExpression: "attribute_not_exists(pk)",
      }),
    );
  } catch (e: any) {
    if (e?.name !== "ConditionalCheckFailedException") throw e;
  }
  if (role === "volunteer") {
    try {
      await ddb.send(
        new PutCommand({
          TableName,
          Item: {
            ...key(GUEST_SCOPE, "profiles#" + username),
            field: "profiles",
            data: {
              id: username,
              vehicle: "Car",
              displayName,
              updatedAt: now,
            },
          },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
    } catch (e: any) {
      if (e?.name !== "ConditionalCheckFailedException") throw e;
    }
  }
  return siteIds;
}

async function guestSession() {
  if (env.GUEST_MODE !== "true" || !env.USER_POOL || !env.CLIENT_ID) {
    throw new Problem("Guest demo disabled", 403);
  }
  const password = await getOrCreateConfigPassword("guest");
  await seedGuestBoardIfMissing();
  return ensureGuestIdentity(cognito, {
    userPoolId: env.USER_POOL,
    clientId: env.CLIENT_ID,
    password,
    guestScope: GUEST_SCOPE,
  });
}

async function demoSession(raw: Record<string, unknown>) {
  if (env.GUEST_MODE !== "true" || !env.USER_POOL || !env.CLIENT_ID) {
    throw new Problem("Judge demo disabled", 403);
  }
  const role = String(raw.role ?? "") as Role;
  if (!(roles as readonly string[]).includes(role)) {
    throw new Problem("Invalid demo role", 422);
  }
  const username = DEMO_USERS[role];
  const password = await getOrCreateConfigPassword("demo#" + role);
  await seedGuestBoardIfMissing();
  const siteIds = await ensureDemoUserRecord(role, username);
  return ensureDemoIdentity(cognito, {
    userPoolId: env.USER_POOL,
    clientId: env.CLIENT_ID,
    password,
    guestScope: GUEST_SCOPE,
    role,
    siteIds,
  });
}

async function notify(message: string) {
  await sns.send(new PublishCommand({ TopicArn: env.TOPIC, Message: message }));
}

async function handleStream(records: any[]) {
  const ws = new ApiGatewayManagementApiClient({ endpoint: env.WS });
  const batchItemFailures: { itemIdentifier: string }[] = [];
  const latestMetaByScope = new Map<string, { version: string; seq?: string }>();

  for (const r of records) {
    const seq = r.dynamodb?.SequenceNumber;
    try {
      const row = r.dynamodb?.NewImage;
      if (!row) continue;
      const scope = row.pk?.S;
      if (!scope) continue;

      if (row.sk?.S === "meta" && row.version?.N) {
        const prev = latestMetaByScope.get(scope);
        if (!prev || Number(row.version.N) >= Number(prev.version)) {
          latestMetaByScope.set(scope, { version: row.version.N, seq });
        }
      }

      const alert = row.data?.M?.alert?.N;
      const prevAlert = r.dynamodb?.OldImage?.data?.M?.alert?.N;
      const claimId = row.data?.M?.id?.S;
      if (
        row.field?.S === "claims" &&
        claimId &&
        Number(row.data?.M?.surplus?.N || 0) > 0 &&
        !row.data?.M?.ack?.BOOL &&
        alert &&
        alert !== prevAlert
      ) {
        await sqs.send(
          new SendMessageCommand({
            QueueUrl: env.QUEUE,
            DelaySeconds: 300,
            MessageBody: JSON.stringify({
              scope,
              claim: claimId,
              alert,
            }),
          }),
        );
      }
    } catch (e: unknown) {
      logError("stream_record", e);
      if (seq) batchItemFailures.push({ itemIdentifier: seq });
    }
  }

  for (const [scope, { version, seq }] of latestMetaByScope.entries()) {
    try {
      const clients = await rows("socket#" + scope);
      await Promise.allSettled(
        clients.map(async (x) => {
          try {
            await ws.send(
              new PostToConnectionCommand({
                ConnectionId: x.sk,
                Data: Buffer.from(JSON.stringify({ version })),
              }),
            );
          } catch (e: any) {
            if (e?.$metadata?.httpStatusCode === 410) {
              await Promise.allSettled([
                ddb.send(new DeleteCommand({ TableName, Key: key(x.pk, x.sk) })),
                ddb.send(
                  new DeleteCommand({
                    TableName,
                    Key: key("socketmap", x.sk),
                  }),
                ),
              ]);
            } else {
              logError("ws_push", e);
            }
          }
        }),
      );
    } catch (e: unknown) {
      logError("stream_ws_fanout", e);
      if (seq && !batchItemFailures.some((f) => f.itemIdentifier === seq)) {
        batchItemFailures.push({ itemIdentifier: seq });
      }
    }
  }

  return { batchItemFailures };
}

async function handleQueue(records: any[]) {
  const batchItemFailures: { itemIdentifier: string }[] = [];
  for (const r of records) {
    try {
      const { scope, claim, alert } = JSON.parse(r.body);
      const c = (await db.read(scope)).claims.find((x) => x.id === claim);
      if (c?.surplus && !c.ack && String(c.alert) === alert) {
        await notify(scope + " · Run " + claim + " needs redirection");
      }
    } catch (e: unknown) {
      logError("sqs_record", e);
      if (r.messageId) batchItemFailures.push({ itemIdentifier: r.messageId });
    }
  }
  return { batchItemFailures };
}

async function scheduled(job: string) {
  const tenants = await rows("tenants");
  const failures: unknown[] = [];
  for (const { scope } of tenants) {
    try {
      if (job === "expiry") {
        await sweep(db, scope);
      } else {
        const s = await db.read(scope);
        if (job === "audit") {
          const errors = audit(s);
          console.log(JSON.stringify({ scope, violations: errors.length }));
          if (errors.length) {
            await notify(
              scope + " inventory check failed: " + errors.join(", "),
            );
          }
        } else if (job === "weather") {
          const summary = await refreshOrgWeather({
            scope,
            sites: s.sites,
            store: getWeatherStore(),
            client: weatherClient,
          });
          console.log(JSON.stringify({ event: "weather_refresh", ...summary }));
        }
      }
    } catch (e: unknown) {
      if (e instanceof Problem && e.status === 409) {
        console.warn(
          JSON.stringify({
            context: `scheduled_${job}_conflict`,
            scope,
            message: e.message,
          }),
        );
        continue;
      }
      logError(`scheduled_${job}`, e);
      failures.push(e);
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `scheduled_${job} failed for ${failures.length} tenant(s)`,
    );
  }
}

export async function handler(event: any) {
  if (event.job) return scheduled(event.job);
  if (event.Records?.[0]?.eventSource === "aws:dynamodb") {
    return handleStream(event.Records);
  }
  if (event.Records?.[0]?.eventSource === "aws:sqs") {
    return handleQueue(event.Records);
  }

  const reply = (statusCode: number, data: unknown) => ({
    statusCode,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
    body: JSON.stringify(data),
  });

  try {
    const ctx = event.requestContext;
    if (ctx?.connectionId) {
      if (ctx.routeKey === "$connect") {
        const ticket = event.queryStringParameters?.ticket;
        if (typeof ticket !== "string" || ticket.length === 0) {
          return reply(403, {});
        }
        const { Attributes: a } = await ddb.send(
          new DeleteCommand({
            TableName,
            Key: key("tickets", hash(ticket)),
            ReturnValues: "ALL_OLD",
          }),
        );
        if (!a || Number(a.ttl) < ttl(0)) return reply(403, {});
        const exp = ttl(7200);
        await Promise.all([
          ddb.send(
            new PutCommand({
              TableName,
              Item: {
                ...key("socket#" + a.scope, ctx.connectionId),
                userId: a.userId,
                ttl: exp,
              },
            }),
          ),
          ddb.send(
            new PutCommand({
              TableName,
              Item: {
                ...key("socketmap", ctx.connectionId),
                scope: a.scope,
                ttl: exp,
              },
            }),
          ),
        ]);
      } else if (ctx.routeKey === "$disconnect") {
        const mapped = await ddb.send(
          new DeleteCommand({
            TableName,
            Key: key("socketmap", ctx.connectionId),
            ReturnValues: "ALL_OLD",
          }),
        );
        if (mapped.Attributes?.scope) {
          await ddb.send(
            new DeleteCommand({
              TableName,
              Key: key("socket#" + mapped.Attributes.scope, ctx.connectionId),
            }),
          );
        }
      }
      return reply(200, {});
    }

    const method = ctx?.http?.method;
    const path = event.rawPath;

    if (path === "/api/public/centres" && method === "GET") {
      const publicState = await db.read(PublicScope);
      return reply(200, {
        centres: listPublicCollectionCentres(publicState),
      });
    }
    if (path === "/api/guest" && method === "POST") {
      return reply(200, await guestSession());
    }
    if (path === "/api/demo" && method === "POST") {
      const demoBody = parseJsonBody(event.body) ?? {};
      return reply(200, await demoSession(demoBody));
    }
    if (path === "/api/signup" && method === "POST") {
      const signupBody = parseJsonBody(event.body, Boolean(event.isBase64Encoded)) ?? {};
      const out = await publicVolunteerSignup(cognito, {
        userPoolId: env.USER_POOL || "",
        publicScope: PublicScope,
        enabled: env.PUBLIC_VOLUNTEER_SIGNUP === "true",
        raw: signupBody,
      });
      const email = String(signupBody.email ?? "").trim().toLowerCase();
      try {
        let saved = false;
        for (let attempt = 0; attempt < 5 && !saved; attempt++) {
          const s = await db.read(PublicScope);
          if (s.users.some((u) => u.id === out.username)) {
            throw new Problem("Username is already taken", 409);
          }
          const now = Date.now();
          const next = normalizeState(structuredClone(s));
          next.users.push({
            id: out.username,
            scope: PublicScope,
            email,
            displayName: out.username,
            role: "volunteer",
            siteIds: [],
            status: "active",
            createdAt: now,
            updatedAt: now,
            history: [
              {
                time: now,
                user: out.username,
                action: "public_signup",
                after: { role: "volunteer", status: "active" },
              },
            ],
          });
          next.version++;
          next.events.unshift({
            id: makeId(),
            time: now,
            user: out.username,
            category: "security",
            op: "public_signup",
            resource: out.username,
            detail: "public_signup · " + out.username + " · volunteer",
          });
          try {
            await db.writeStateOnly!(s, next);
            saved = true;
          } catch (writeErr) {
            if (
              writeErr instanceof Problem &&
              writeErr.status === 409 &&
              attempt < 4
            ) {
              continue;
            }
            throw writeErr;
          }
        }
      } catch (e) {
        if (env.USER_POOL) {
          try {
            await cognito.send(
              new AdminDeleteUserCommand({
                UserPoolId: env.USER_POOL,
                Username: out.username,
              }),
            );
          } catch (rollbackErr) {
            logError("signup_cognito_rollback", rollbackErr, ctx?.requestId);
          }
        }
        throw e;
      }
      return reply(201, out);
    }
    if (path === "/api/invitations/preview" && method === "POST") {
      const body = parseJsonBody(event.body, Boolean(event.isBase64Encoded)) ?? {};
      const info = await previewInvitationByToken(db, String(body.token || ""));
      return reply(200, info);
    }
    if (path === "/api/invitations/accept" && method === "POST") {
      const body = parseJsonBody(event.body, Boolean(event.isBase64Encoded)) ?? {};
      if (!env.USER_POOL) throw new Problem("User pool unavailable", 500);
      const token = String(body.token || "");
      const username = validateUsername(String(body.username || ""));
      if (isReservedUsername(username)) {
        throw new Problem("That username is reserved", 422);
      }
      const password = String(body.password || "");
      validatePasswordStrength(password);

      const preview = await previewInvitationByToken(db, token);
      if (preview.status === "pending") {
        throw new Problem("Invitation awaiting administrator approval", 409);
      }
      if (preview.status !== "approved") {
        throw new Problem("Invitation is no longer valid.", 409);
      }
      const tokenHash = hash(token);
      const lookup = await db.getInvite?.(tokenHash);
      if (!lookup) throw new Problem("Invitation not found.", 404);
      const s = await db.read(lookup.scope);
      const inv = s.invitations.find((x) => x.id === lookup.invitationId);
      if (!inv) throw new Problem("Invitation not found.", 404);
      if (s.users.some((u) => u.id === username)) {
        throw new Problem("Username is already taken.", 409);
      }
      const [orgId, cityCode] = inv.scope.split("#");

      await createCognitoUserSafely(cognito, {
        userPoolId: env.USER_POOL,
        username,
        email: inv.email,
        password,
        orgId,
        cityCode,
        role: inv.role,
        siteIds: inv.siteIds,
        emailVerified: true,
      });
      let accepted;
      try {
        accepted = await acceptInvitationByToken(db, {
          token,
          username,
          displayName:
            typeof body.displayName === "string" ? body.displayName : undefined,
        });
      } catch (e) {
        try {
          await cognito.send(
            new AdminDeleteUserCommand({
              UserPoolId: env.USER_POOL,
              Username: username,
            }),
          );
        } catch (rollbackErr) {
          logError("invite_cognito_rollback", rollbackErr, ctx?.requestId);
        }
        throw e;
      }
      return reply(201, {
        ok: true,
        username,
        role: accepted.user.role,
        scope: accepted.scope,
      });
    }

    const jwt = ctx?.authorizer?.jwt?.claims as
      | Record<string, unknown>
      | undefined;
    if (!jwt) throw new Problem("Unauthorized", 401);
    if (jwt.token_use !== "id") throw new Problem("Invalid token type", 403);
    const org = typeof jwt["custom:orgId"] === "string" ? jwt["custom:orgId"] : "";
    const city =
      typeof jwt["custom:cityCode"] === "string" ? jwt["custom:cityCode"] : "";
    if (!SCOPE_PART_RE.test(org) || !SCOPE_PART_RE.test(city)) {
      throw new Problem("Missing organization or city", 403);
    }
    const groups = parseCognitoGroups(jwt["cognito:groups"]);
    if (groups.length === 0) throw new Problem("No assigned group", 403);
    if (groups.length > 1) {
      throw new Problem(
        "Ambiguous role assignment. Contact an administrator.",
        403,
      );
    }
    const scope = org + "#" + city;
    const s = await db.read(scope);
    const p: Person = resolvePrincipalFromJwt(jwt, s);
    const body = parseJsonBody(event.body, Boolean(event.isBase64Encoded));

    if (path === "/api/weather" && method === "GET") {
      const out = await handleWeatherGet(
        s,
        p,
        getWeatherStore(),
        weatherClient.getMetrics(),
      );
      return reply(out.status, out);
    }
    if (path === "/api/weather/refresh" && method === "POST") {
      const out = await handleWeatherRefresh(
        s,
        p,
        getWeatherStore(),
        weatherClient,
        body?.force === true,
      );
      return reply(out.status, out);
    }
    if (path === "/api/weather/config" && method === "POST") {
      const out = await handleWeatherConfig(
        s,
        p,
        getWeatherStore(),
        body ?? {},
      );
      return reply(out.status, out);
    }

    if (path === "/api/socket") {
      if (method !== "POST") return reply(405, { message: "Method not allowed" });
      authorize(p, s, "socket");
      const ticket = crypto.randomUUID();
      await ddb.send(
        new PutCommand({
          TableName,
          Item: {
            ...key("tickets", hash(ticket)),
            ttl: ttl(60),
            scope,
            userId: p.id,
          },
        }),
      );
      return reply(200, { ticket });
    }

    if (path === "/api/uploads/presign") {
      if (method !== "POST") return reply(405, { message: "Method not allowed" });
      const kind = body?.kind === "delivery" ? "delivery" : "lot";
      let targetSite = "";
      if (kind === "lot") {
        authorize(p, s, "upload_lot");
        targetSite = String(body?.site || "");
        assertSiteAccess(p, targetSite, "point");
        const siteRow = s.sites.find((x) => x.id === targetSite);
        if (!siteRow || siteRow.kind !== "point") {
          throw new Problem("Collection point not found", 404);
        }
      } else {
        authorize(p, s, "upload_delivery");
        const claimId = String(body?.claim || "");
        const claimRow = s.claims.find((x) => x.id === claimId);
        if (!claimRow || !active(claimRow)) {
          throw new Problem("Active claim not found", 404);
        }
        if (
          !["admin", "coordinator"].includes(p.role) &&
          claimRow.user !== p.id
        ) {
          throw new Problem("This is another volunteer's run.", 403);
        }
        const needRow = s.needs.find((x) => x.id === claimRow.need);
        if (
          !needRow ||
          !isOpenNeed(needRow) ||
          claimRow.status !== "En route" ||
          claimRow.surplus > 0
        ) {
          throw new Problem("Claim is not ready for delivery photo", 409);
        }
        targetSite = needRow.site;
      }
      const ownerSub = String(jwt.sub || p.id);
      const signed = await presignPhotoUpload(s3, {
        bucket: Bucket,
        org,
        city,
        site: targetSite,
        ownerSub,
        kind,
        size: Number(body?.size),
        contentType: String(body?.contentType || "image/jpeg"),
      });
      return reply(200, signed);
    }

    if (path === "/api/uploads/view") {
      if (method !== "POST") return reply(405, { message: "Method not allowed" });
      authorize(p, s, "upload_view");
      const rawKey = String(body?.key || "");
      const photo = s.photos.find((x) => x.key === rawKey);
      if (!photo) throw new Problem("Unknown photo", 404);
      assertPhotoAccess(p, s, photo);
      const signed = await presignPhotoView(s3, {
        bucket: Bucket,
        cleanKey: photo.key,
        expectedOrg: org,
        expectedCity: city,
      });
      return reply(200, signed);
    }

    const originalBody = body ? { ...body } : undefined;
    const requestBody = body ? { ...body } : undefined;
    let rawKeyToDelete: string | undefined;

    if (requestBody && "photo" in requestBody && requestBody.photo) {
      const op = path === "/api/claims" ? "claim" : String(requestBody.op || "");
      if (op !== "intake" && op !== "deliver") {
        throw new Problem("Photo uploads are only permitted on intake or delivery", 422);
      }
      authorize(p, s, op);
      const reqKey = event.headers?.["idempotency-key"] || "";
      const existingReceipt = reqKey
        ? await db.receipt(scope, hash(p.id + ":" + reqKey))
        : undefined;
      if (!existingReceipt) {
        if (Number(requestBody.version) !== s.version) {
          throw new Problem("Board changed. Review current quantities and try again.", 409);
        }
        const ownerSub = String(jwt.sub || p.id);
        const rawKey = String(requestBody.photo);
        let expectedSite = "";
        let shouldReencode = true;
        if (op === "intake") {
          expectedSite = String(requestBody.site || "");
          assertSiteAccess(p, expectedSite, "point");
        } else {
          const claimRow = s.claims.find((x: Claim) => x.id === String(requestBody.claim || ""));
          if (!claimRow || claimRow.status !== "En route" || claimRow.surplus > 0) {
            throw new Problem("Claim is not ready for delivery photo", 409);
          }
          if (
            !["admin", "coordinator"].includes(p.role) &&
            claimRow.user !== p.id
          ) {
            throw new Problem("This is another volunteer's run.", 403);
          }
          const needRow = s.needs.find((x) => x.id === claimRow.need);
          if (!needRow || !isOpenNeed(needRow)) {
            throw new Problem("Review updated shelter needs first", 409);
          }
          expectedSite = needRow.site;
          if ((needRow.lock ?? 0) > Date.now()) {
            throw new Problem("Too many attempts. Wait five minutes.", 429);
          }
          if (!safeEqualHex(hash(needRow.id + String(requestBody.pin || "")), needRow.hash)) {
            // Defer to request() to persist failed attempt/lock without deleting raw photo
            // and without altering originalBody used for idempotency digest matching.
            shouldReencode = false;
            delete requestBody.photo;
          }
        }
        if (shouldReencode) {
          if (!validateRawKeyOwnership(rawKey, org, city, ownerSub)) {
            throw new Problem("Wrong upload owner", 403);
          }
          if (rawKey.split("/")[3] !== expectedSite) {
            throw new Problem("Photo site does not match target site", 403);
          }
          const reencoded = await reencodePhotoToClean(s3, {
            bucket: Bucket,
            rawKey,
            expectedOrg: org,
            expectedCity: city,
            expectedOwnerSub: ownerSub,
            deleteRaw: false,
          });
          rawKeyToDelete = rawKey;
          requestBody.photo = reencoded.cleanKey;
          requestBody.photoKey = reencoded.cleanKey;
          const filePart = reencoded.cleanKey.split("/").at(-1) || "";
          requestBody.photoId = filePart.replace(/\.jpg$/, "") || crypto.randomUUID();
        }
      }
    }

    const needsWeather =
      path === "/api/matches" ||
      path === "/api/claims" ||
      requestBody?.op === "claim" ||
      requestBody?.op === "reroute";
    const wxCtx = needsWeather
      ? await loadWeatherMatchContext(scope, getWeatherStore())
      : undefined;

    const out = await request(
      db,
      p,
      path,
      requestBody,
      event.headers?.["idempotency-key"],
      {
        trustedJwt: true,
        weatherMap: wxCtx?.weatherMap,
        weatherConfig: wxCtx?.weatherConfig,
        digestBody: originalBody,
      },
    );

    if (rawKeyToDelete && out.status < 300) {
      await deleteRawPhoto(s3, Bucket, rawKeyToDelete);
    }

    let cognitoSynced: boolean | undefined;
    let warning: string | undefined;
    if (
      env.USER_POOL &&
      out.status < 300 &&
      "user" in out &&
      out.user &&
      requestBody?.op
    ) {
      if (requestBody.op === "user_role") {
        try {
          await syncCognitoUserRole(cognito, {
            userPoolId: env.USER_POOL,
            username: out.user.id,
            nextRole: out.user.role,
          });
        } catch (e: unknown) {
          logError("cognito_role_sync", e, ctx?.requestId);
          cognitoSynced = false;
          warning = "Saved to board, but identity provider sync failed. Retry or check logs.";
        }
      } else if (requestBody.op === "user_status") {
        try {
          await setCognitoUserEnabled(cognito, {
            userPoolId: env.USER_POOL,
            username: out.user.id,
            enabled: out.user.status === "active",
          });
        } catch (e: unknown) {
          logError("cognito_status_sync", e, ctx?.requestId);
          cognitoSynced = false;
          warning = "Saved to board, but identity provider sync failed. Retry or check logs.";
        }
      }
    }

    return reply(
      out.status,
      cognitoSynced === false ? { ...out, cognitoSynced: false, warning } : out,
    );
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { message: e.message });
    logError("handler", e, event?.requestContext?.requestId);
    return reply(500, { message: "Service unavailable. Retry shortly." });
  }
}

export { userSiteIds };
