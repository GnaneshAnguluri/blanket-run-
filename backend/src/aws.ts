import jpeg from "jpeg-js";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  DeleteCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import {
  CognitoIdentityProviderClient,
  AdminGetUserCommand,
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  AdminAddUserToGroupCommand,
  AdminInitiateAuthCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { type State, type Person, audit } from "../../packages/shared";
import { seed, Problem } from "./domain";
import { type DB, type Receipt, request, sweep } from "./service";
const env = process.env,
  TableName = env.TABLE!,
  Bucket = env.BUCKET!;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const s3 = new S3Client({}),
  sns = new SNSClient({}),
  sqs = new SQSClient({}),
  cognito = new CognitoIdentityProviderClient({});
const GUEST_ORG = "demo",
  GUEST_CITY = "south_delhi",
  GUEST_SCOPE = GUEST_ORG + "#" + GUEST_CITY,
  GUEST_USER = "guest_demo";
async function guestSession() {
  if (env.GUEST_MODE !== "true" || !env.USER_POOL || !env.CLIENT_ID)
    throw new Problem("Guest demo disabled", 403);
  const cfg = await ddb.send(
    new GetCommand({
      TableName,
      Key: key("config", "guest"),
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
          Item: { ...key("config", "guest"), password },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
    } catch (e: any) {
      if (e.name !== "ConditionalCheckFailedException") throw e;
      const again = await ddb.send(
        new GetCommand({
          TableName,
          Key: key("config", "guest"),
          ConsistentRead: true,
        }),
      );
      password = again.Item?.password as string;
    }
  }
  try {
    await cognito.send(
      new AdminGetUserCommand({
        UserPoolId: env.USER_POOL,
        Username: GUEST_USER,
      }),
    );
  } catch (e: any) {
    if (e.name !== "UserNotFoundException") throw e;
    await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: env.USER_POOL,
        Username: GUEST_USER,
        MessageAction: "SUPPRESS",
        UserAttributes: [
          { Name: "email", Value: "guest-demo@blanketrun.local" },
          { Name: "email_verified", Value: "true" },
          { Name: "custom:orgId", Value: GUEST_ORG },
          { Name: "custom:cityCode", Value: GUEST_CITY },
        ],
      }),
    );
    await cognito.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: env.USER_POOL,
        Username: GUEST_USER,
        Password: password,
        Permanent: true,
      }),
    );
    await cognito.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: env.USER_POOL,
        Username: GUEST_USER,
        GroupName: "coordinator",
      }),
    );
  }
  const existing = await ddb.send(
    new GetCommand({
      TableName,
      Key: key(GUEST_SCOPE, "meta"),
      ConsistentRead: true,
    }),
  );
  if (!existing.Item) {
    const initial = seed(GUEST_SCOPE, true);
    initial.version = 1;
    const tx: NonNullable<
      ConstructorParameters<typeof TransactWriteCommand>[0]["TransactItems"]
    > = [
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
    for (const field of fields)
      for (const data of initial[field])
        tx.push({
          Put: {
            TableName,
            Item: { ...key(GUEST_SCOPE, field + "#" + data.id), data, field },
          },
        });
    try {
      await ddb.send(new TransactWriteCommand({ TransactItems: tx }));
    } catch (e: any) {
      if (e.name !== "TransactionCanceledException") throw e;
    }
  }
  const auth = await cognito.send(
    new AdminInitiateAuthCommand({
      UserPoolId: env.USER_POOL,
      ClientId: env.CLIENT_ID,
      AuthFlow: "ADMIN_USER_PASSWORD_AUTH",
      AuthParameters: { USERNAME: GUEST_USER, PASSWORD: password },
    }),
  );
  const idToken = auth.AuthenticationResult?.IdToken;
  if (!idToken) throw new Problem("Could not start guest session", 500);
  return { idToken };
}
const ttl = (sec: number) => Math.floor(Date.now() / 1000) + sec;
const key = (pk: string, sk: string) => ({ pk, sk });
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
const fields = [
  "sites",
  "lots",
  "needs",
  "profiles",
  "claims",
  "events",
] as const;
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
    s.version = meta.Item.version;
    s.low = meta.Item.low;
    const records = await rows(scope);
    if (records.find((x) => x.sk === "meta")?.version !== s.version)
      throw new Problem("Board updated. Retry.");
    for (const f of fields)
      (s[f] as unknown[]) = records
        .filter((x) => x.field === f)
        .map((x) => x.data);
    s.events.sort((a, b) => b.time - a.time);
    return s;
  },
  async receipt(scope, k) {
    return (
      await ddb.send(
        new GetCommand({
          TableName,
          Key: key("receipt#" + scope, k),
          ConsistentRead: true,
        }),
      )
    ).Item?.receipt as Receipt | undefined;
  },
  async write(old, s, k, receipt) {
    const tx: NonNullable<
      ConstructorParameters<typeof TransactWriteCommand>[0]["TransactItems"]
    > = [
      {
        Put: {
          TableName,
          Item: { ...key(s.scope, "meta"), version: s.version, low: s.low },
          ConditionExpression: "attribute_not_exists(pk) OR #v = :v",
          ExpressionAttributeNames: { "#v": "version" },
          ExpressionAttributeValues: { ":v": old.version },
        },
      },
      {
        Put: {
          TableName,
          Item: { ...key("receipt#" + s.scope, k), receipt, ttl: ttl(86400) },
          ConditionExpression: "attribute_not_exists(pk)",
        },
      },
    ];
    for (const field of fields) {
      const prev = new Map(old[field].map((x) => [x.id, JSON.stringify(x)]));
      for (const data of s[field])
        if (prev.get(data.id) !== JSON.stringify(data))
          tx.push({
            Put: {
              TableName,
              Item: { ...key(s.scope, field + "#" + data.id), data, field },
            },
          });
    }
    if (tx.length > 100)
      throw new Problem("Too many changed records for one transaction", 422);
    try {
      await ddb.send(new TransactWriteCommand({ TransactItems: tx }));
    } catch (e: any) {
      if (e.name === "TransactionCanceledException")
        throw new Problem("Concurrent update. Refresh before trying again.");
      throw e;
    }
  },
};
async function notify(message: string) {
  await sns.send(new PublishCommand({ TopicArn: env.TOPIC, Message: message }));
}
async function stream(records: any[]) {
  const ws = new ApiGatewayManagementApiClient({ endpoint: env.WS });
  for (const r of records) {
    const row = r.dynamodb.NewImage;
    if (!row) continue;
    const scope = row.pk.S;
    if (row.sk.S === "meta") {
      const clients = await rows("socket#" + scope);
      await Promise.all(
        clients.map(async (x) => {
          try {
            await ws.send(
              new PostToConnectionCommand({
                ConnectionId: x.sk,
                Data: Buffer.from(JSON.stringify({ version: row.version.N })),
              }),
            );
          } catch (e: any) {
            if (e.$metadata?.httpStatusCode === 410)
              await ddb.send(
                new DeleteCommand({ TableName, Key: key(x.pk, x.sk) }),
              );
            else throw e;
          }
        }),
      );
    }
    const alert = row.data?.M?.alert?.N;
    const prevAlert = r.dynamodb.OldImage?.data?.M?.alert?.N;
    if (
      row.field?.S === "claims" &&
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
            claim: row.data.M.id.S,
            alert,
          }),
        }),
      );
    }
  }
}
async function scheduled(job: string) {
  for (const { scope } of await rows("tenants")) {
    if (job === "expiry") await sweep(db, scope);
    else {
      const s = await db.read(scope);
      if (job === "audit") {
        const errors = audit(s);
        console.log(JSON.stringify({ scope, violations: errors.length }));
        if (errors.length)
          await notify(scope + " inventory check failed: " + errors.join(", "));
      } else if (job === "weather" && s.sites.length) {
        const { lat, lng } = s.sites[0];
        const forecast = await fetch(
          "https://api.open-meteo.com/v1/forecast?latitude=" +
            lat +
            "&longitude=" +
            lng +
            "&daily=temperature_2m_min&timezone=auto&forecast_days=1",
        );
        if (forecast.ok) {
          const data = (await forecast.json()) as any;
          const low = data.daily.temperature_2m_min[0];
          if (Number.isFinite(low) && low !== s.low)
            await request(
              db,
              { scope, id: "Forecast", role: "system" },
              "/api/action",
              { op: "weather", low, version: s.version },
              crypto.randomUUID(),
            );
        }
      }
    }
  }
}
async function signupUser(raw: any) {
  if (env.GUEST_MODE !== "true" || !env.USER_POOL)
    throw new Problem("Public signup disabled", 403);
  const username = String(raw?.username || "").trim();
  const email = String(raw?.email || "").trim().toLowerCase();
  const password = String(raw?.password || "");
  const org = String(raw?.orgId || GUEST_ORG).trim() || GUEST_ORG;
  const city = String(raw?.cityCode || GUEST_CITY).trim() || GUEST_CITY;
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username))
    throw new Problem(
      "Username must be 3–32 characters (letters, digits, . _ -)",
      422,
    );
  if (username === GUEST_USER)
    throw new Problem("That username is reserved", 422);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Problem("Enter a valid email address", 422);
  if (password.length < 8)
    throw new Problem("Password must be at least 8 characters", 422);
  if (![org, city].every((v) => /^[\w-]{1,40}$/.test(v)))
    throw new Problem(
      "Org and city may only use letters, digits, _ or -",
      422,
    );
  const scope = org + "#" + city;
  const existingTenant =
    scope === GUEST_SCOPE ||
    Boolean(
      (
        await ddb.send(
          new GetCommand({
            TableName,
            Key: key("tenants", scope),
            ConsistentRead: true,
          }),
        )
      ).Item,
    );
  const role = existingTenant ? "volunteer" : "coordinator";
  try {
    await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: env.USER_POOL,
        Username: username,
        MessageAction: "SUPPRESS",
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "email_verified", Value: "true" },
          { Name: "custom:orgId", Value: org },
          { Name: "custom:cityCode", Value: city },
        ],
      }),
    );
  } catch (e: any) {
    if (e.name === "UsernameExistsException")
      throw new Problem("Username is already taken", 409);
    if (e.name === "InvalidParameterException")
      throw new Problem(e.message || "Invalid account details", 422);
    throw e;
  }
  try {
    await cognito.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: env.USER_POOL,
        Username: username,
        Password: password,
        Permanent: true,
      }),
    );
    await cognito.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: env.USER_POOL,
        Username: username,
        GroupName: role,
      }),
    );
    if (!existingTenant)
      await ddb.send(
        new PutCommand({
          TableName,
          Item: { ...key("tenants", scope), scope },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
  } catch (e: any) {
    if (e.name === "InvalidPasswordException")
      throw new Problem(
        "Password must include upper, lower, number, and symbol (min 8 chars)",
        422,
      );
    if (e.name !== "ConditionalCheckFailedException") throw e;
  }
  return { ok: true, username, role, scope };
}
export async function handler(event: any) {
  if (event.job) return scheduled(event.job);
  if (event.Records?.[0]?.eventSource === "aws:dynamodb")
    return stream(event.Records);
  if (event.Records) {
    for (const r of event.Records) {
      const { scope, claim, alert } = JSON.parse(r.body);
      const c = (await db.read(scope)).claims.find((x) => x.id === claim);
      if (c?.surplus && !c.ack && String(c.alert) === alert)
        await notify(scope + " · Run " + claim + " needs redirection");
    }
    return;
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
    if (ctx.connectionId) {
      if (ctx.routeKey === "$connect") {
        const ticket = event.queryStringParameters?.ticket;
        if (!ticket) return reply(403, {});
        const { Attributes: a } = await ddb.send(
          new DeleteCommand({
            TableName,
            Key: key("tickets", ticket),
            ReturnValues: "ALL_OLD",
          }),
        );
        if (!a || a.ttl < ttl(0)) return reply(403, {});
        await ddb.send(
          new PutCommand({
            TableName,
            Item: {
              ...key("socket#" + a.scope, ctx.connectionId),
              ttl: ttl(7200),
            },
          }),
        );
      }
      return reply(200, {});
    }
    if (event.rawPath === "/api/guest" && ctx.http?.method === "POST") {
      return reply(200, await guestSession());
    }
    if (event.rawPath === "/api/signup" && ctx.http?.method === "POST") {
      const signupBody = event.body ? JSON.parse(event.body) : {};
      return reply(201, await signupUser(signupBody));
    }
    const jwt = ctx.authorizer?.jwt?.claims;
    const org = jwt?.["custom:orgId"],
      city = jwt?.["custom:cityCode"];
    if (
      ![org, city].every(
        (v) => typeof v === "string" && /^[\w-]{1,60}$/.test(v),
      ) ||
      jwt.token_use !== "id"
    )
      throw new Problem("Missing organization or city", 403);
    const scope = org + "#" + city;
    const groups = new Set(
      String(jwt["cognito:groups"] || "")
        .split(/[^a-z_]+/)
        .filter(Boolean),
    );
    const role = [
      "admin",
      "coordinator",
      "point_manager",
      "shelter_staff",
      "volunteer",
    ].find((x) => groups.has(x));
    if (!role) throw new Problem("No assigned group", 403);
    const p: Person = {
      scope,
      id: jwt["cognito:username"] || jwt.sub,
      role,
      site: jwt["custom:site"],
    };
    const path = event.rawPath,
      body = event.body ? JSON.parse(event.body) : undefined;
    if (path === "/api/socket") {
      const ticket = crypto.randomUUID();
      await ddb.send(
        new PutCommand({
          TableName,
          Item: { ...key("tickets", ticket), ttl: ttl(60), scope },
        }),
      );
      return reply(200, { ticket });
    }
    if (path === "/api/uploads/presign") {
      if (!Number.isInteger(body?.size) || body.size < 1 || body.size > 5242880)
        throw new Problem("Invalid image size", 422);
      const Key =
        "raw/" +
        org +
        "/" +
        city +
        "/" +
        jwt.sub +
        "/" +
        crypto.randomUUID() +
        ".jpg";
      return reply(200, {
        key: Key,
        url: await getSignedUrl(
          s3,
          new PutObjectCommand({
            Bucket,
            Key,
            ContentType: "image/jpeg",
            ContentLength: body.size,
          }),
          {
            expiresIn: 300,
            signableHeaders: new Set(["content-type", "content-length"]),
          },
        ),
      });
    }

    if (path === "/api/uploads/view") {
      const Key = body?.key;
      if (
        typeof Key !== "string" ||
        !Key.startsWith("clean/" + org + "/" + city + "/")
      )
        throw new Problem("Unknown photo", 403);
      return reply(200, {
        url: await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key }), {
          expiresIn: 900,
        }),
      });
    }
    if (body?.photo) {
      const Key = String(body.photo);
      if (!Key.startsWith("raw/" + org + "/" + city + "/" + jwt.sub + "/"))
        throw new Problem("Wrong upload owner", 403);
      const object = await s3.send(new GetObjectCommand({ Bucket, Key }));
      if (
        !object.Body ||
        !object.ContentLength ||
        object.ContentLength > 5242880
      )
        throw new Problem("Invalid image", 422);
      let image;
      try {
        image = jpeg.decode(await object.Body.transformToByteArray(), {
          maxResolutionInMP: 3,
          maxMemoryUsageInMB: 128,
        });
      } catch {
        throw new Problem("Invalid JPEG image", 422);
      }
      const safe = jpeg.encode(
        { data: image.data, width: image.width, height: image.height },
        82,
      );
      body.photo = Key.replace(/^raw\//, "clean/");
      await s3.send(
        new PutObjectCommand({
          Bucket,
          Key: body.photo,
          ContentType: "image/jpeg",
          Body: safe.data,
        }),
      );
    }

    const out = await request(
      db,
      p,
      path,
      body,
      event.headers?.["idempotency-key"],
    );
    if (
      body?.op === "site" &&
      out.status < 300 &&
      ["admin", "coordinator"].includes(role)
    )
      await ddb.send(
        new PutCommand({
          TableName,
          Item: { ...key("tenants", scope), scope },
        }),
      );
    return reply(out.status, out);
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { message: e.message });
    console.error(e instanceof Error ? e.name : "Unknown error");
    return reply(500, { message: "Service unavailable. Retry shortly." });
  }
}
