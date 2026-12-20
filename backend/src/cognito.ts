import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminGetUserCommand,
  AdminInitiateAuthCommand,
  AdminListGroupsForUserCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand,
  AdminUserGlobalSignOutCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { type Role, roles } from "../../packages/shared.ts";
import { Problem } from "./domain.ts";

export type SendClient = { send(command: any): Promise<any> };

export const GUEST_ORG = "demo";
export const GUEST_CITY = "south_delhi";
export const GUEST_SCOPE = `${GUEST_ORG}#${GUEST_CITY}`;
export const GUEST_USER = "guest_demo";
export const DEMO_USERS: Record<Role, string> = {
  volunteer: "demo_volunteer",
  shelter_staff: "demo_shelter_staff",
  point_manager: "demo_point_manager",
  coordinator: "demo_coordinator",
  admin: "demo_admin",
};

export function isReservedUsername(username: string): boolean {
  const lower = String(username ?? "").trim().toLowerCase();
  return lower === GUEST_USER || lower.startsWith("demo_");
}

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCOPE_SEGMENT_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SITE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ROLE_SET = new Set<string>(roles);

function parseScope(scope: string): { orgId: string; cityCode: string } {
  const parts = String(scope ?? "").split("#");
  if (
    parts.length !== 2 ||
    !SCOPE_SEGMENT_RE.test(parts[0]) ||
    !SCOPE_SEGMENT_RE.test(parts[1])
  ) {
    throw new Problem("Invalid scope format", 422);
  }
  return { orgId: parts[0], cityCode: parts[1] };
}

function mapCognitoError(err: any): never {
  if (err instanceof Problem) throw err;
  if (err?.name === "UsernameExistsException") {
    throw new Problem("Username is already taken", 409);
  }
  if (err?.name === "InvalidPasswordException") {
    throw new Problem(
      "Password must be at least 10 characters and include uppercase, lowercase, number, and symbol",
      422,
    );
  }
  if (err?.name === "InvalidParameterException") {
    throw new Problem(err.message || "Invalid account details", 422);
  }
  throw err;
}

async function listUserGroups(
  client: SendClient,
  userPoolId: string,
  username: string,
): Promise<string[]> {
  const groups: string[] = [];
  let nextToken: string | undefined;
  do {
    const res = await client.send(
      new AdminListGroupsForUserCommand({
        UserPoolId: userPoolId,
        Username: username,
        NextToken: nextToken,
      }),
    );
    for (const g of res?.Groups ?? []) {
      if (typeof g?.GroupName === "string") groups.push(g.GroupName);
    }
    nextToken = res?.NextToken;
  } while (nextToken);
  return groups;
}

export function validatePasswordStrength(password: string): void {
  if (
    typeof password !== "string" ||
    password.length < 10 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9\s]/.test(password)
  ) {
    throw new Problem(
      "Password must be at least 10 characters and include uppercase, lowercase, number, and symbol",
      422,
    );
  }
  if (password.length > 256) {
    throw new Problem("Password must be at most 256 characters", 422);
  }
}

export function validateUsername(username: string): string {
  const trimmed = String(username ?? "").trim();
  if (!USERNAME_RE.test(trimmed)) {
    throw new Problem(
      "Username must be 3-32 characters (letters, digits, . _ -)",
      422,
    );
  }
  return trimmed;
}

export interface CreateCognitoUserParams {
  userPoolId: string;
  username: string;
  email: string;
  password: string;
  orgId: string;
  cityCode: string;
  role: Role;
  siteIds?: string[];
  emailVerified?: boolean;
}

export async function createCognitoUserSafely(
  client: SendClient,
  params: CreateCognitoUserParams,
): Promise<{
  username: string;
  email: string;
  orgId: string;
  cityCode: string;
  role: Role;
}> {
  const username = validateUsername(params.username);
  const email = String(params.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    throw new Problem("Enter a valid email address", 422);
  }
  validatePasswordStrength(params.password);

  const orgId = String(params.orgId ?? "").trim();
  const cityCode = String(params.cityCode ?? "").trim();
  if (!SCOPE_SEGMENT_RE.test(orgId) || !SCOPE_SEGMENT_RE.test(cityCode)) {
    throw new Problem(
      "Org and city may only use letters, digits, _ or -",
      422,
    );
  }
  if (!ROLE_SET.has(params.role)) {
    throw new Problem("Invalid role", 422);
  }

  const attributes = [
    { Name: "email", Value: email },
    { Name: "email_verified", Value: params.emailVerified ? "true" : "false" },
    { Name: "custom:orgId", Value: orgId },
    { Name: "custom:cityCode", Value: cityCode },
  ];
  const firstSite = params.siteIds?.[0]?.trim();
  if (firstSite) {
    if (!SITE_ID_RE.test(firstSite)) {
      throw new Problem("Invalid site ID", 422);
    }
    attributes.push({ Name: "custom:site", Value: firstSite });
  }

  try {
    await client.send(
      new AdminCreateUserCommand({
        UserPoolId: params.userPoolId,
        Username: username,
        MessageAction: "SUPPRESS",
        UserAttributes: attributes,
      }),
    );
  } catch (err: any) {
    mapCognitoError(err);
  }

  try {
    await client.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: params.userPoolId,
        Username: username,
        Password: params.password,
        Permanent: true,
      }),
    );
    await client.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: params.userPoolId,
        Username: username,
        GroupName: params.role,
      }),
    );
  } catch (err: any) {
    try {
      await client.send(
        new AdminDeleteUserCommand({
          UserPoolId: params.userPoolId,
          Username: username,
        }),
      );
    } catch {
      // Do not mask the original provisioning error.
    }
    mapCognitoError(err);
  }

  return { username, email, orgId, cityCode, role: params.role };
}

export interface SyncCognitoUserRoleParams {
  userPoolId: string;
  username: string;
  nextRole: Role;
}

export async function syncCognitoUserRole(
  client: SendClient,
  params: SyncCognitoUserRoleParams,
): Promise<{ username: string; role: Role; removed: string[] }> {
  const username = validateUsername(params.username);
  if (!ROLE_SET.has(params.nextRole)) {
    throw new Problem("Invalid role", 422);
  }

  const existing = await listUserGroups(client, params.userPoolId, username);
  const removed: string[] = [];
  for (const group of existing) {
    if (ROLE_SET.has(group) && group !== params.nextRole) {
      await client.send(
        new AdminRemoveUserFromGroupCommand({
          UserPoolId: params.userPoolId,
          Username: username,
          GroupName: group,
        }),
      );
      removed.push(group);
    }
  }
  if (!existing.includes(params.nextRole)) {
    await client.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: params.userPoolId,
        Username: username,
        GroupName: params.nextRole,
      }),
    );
  }
  await client.send(
    new AdminUserGlobalSignOutCommand({
      UserPoolId: params.userPoolId,
      Username: username,
    }),
  );

  return { username, role: params.nextRole, removed };
}

export interface SetCognitoUserEnabledParams {
  userPoolId: string;
  username: string;
  enabled: boolean;
}

export async function setCognitoUserEnabled(
  client: SendClient,
  params: SetCognitoUserEnabledParams,
): Promise<{ username: string; enabled: boolean }> {
  const username = validateUsername(params.username);
  if (params.enabled) {
    await client.send(
      new AdminEnableUserCommand({
        UserPoolId: params.userPoolId,
        Username: username,
      }),
    );
  } else {
    await client.send(
      new AdminDisableUserCommand({
        UserPoolId: params.userPoolId,
        Username: username,
      }),
    );
    await client.send(
      new AdminUserGlobalSignOutCommand({
        UserPoolId: params.userPoolId,
        Username: username,
      }),
    );
  }
  return { username, enabled: params.enabled };
}

export interface EnsureGuestIdentityParams {
  userPoolId: string;
  clientId: string;
  password: string;
  guestScope?: string;
}

export interface EnsureDemoIdentityParams extends EnsureGuestIdentityParams {
  role: Role;
  siteIds?: string[];
}

async function ensureRoleIdentity(
  client: SendClient,
  params: {
    userPoolId: string;
    clientId: string;
    password: string;
    guestScope: string;
    username: string;
    email: string;
    role: Role;
    siteIds?: string[];
  },
): Promise<{ idToken: string; accessToken?: string; refreshToken?: string }> {
  const { orgId, cityCode } = parseScope(params.guestScope);
  validatePasswordStrength(params.password);
  if (!ROLE_SET.has(params.role)) {
    throw new Problem("Invalid demo role", 422);
  }

  let needsConvergence = false;
  try {
    await client.send(
      new AdminGetUserCommand({
        UserPoolId: params.userPoolId,
        Username: params.username,
      }),
    );
    needsConvergence = true;
  } catch (err: any) {
    if (err?.name !== "UserNotFoundException") throw err;
    try {
      await createCognitoUserSafely(client, {
        userPoolId: params.userPoolId,
        username: params.username,
        email: params.email,
        password: params.password,
        orgId,
        cityCode,
        role: params.role,
        siteIds: params.siteIds,
        emailVerified: true,
      });
    } catch (createErr: any) {
      if (createErr instanceof Problem && createErr.status === 409) {
        needsConvergence = true;
      } else {
        throw createErr;
      }
    }
  }

  if (needsConvergence) {
    await client.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: params.userPoolId,
        Username: params.username,
        Password: params.password,
        Permanent: true,
      }),
    );
    const existingGroups = await listUserGroups(
      client,
      params.userPoolId,
      params.username,
    );
    let removedOther = false;
    for (const group of existingGroups) {
      if (ROLE_SET.has(group) && group !== params.role) {
        await client.send(
          new AdminRemoveUserFromGroupCommand({
            UserPoolId: params.userPoolId,
            Username: params.username,
            GroupName: group,
          }),
        );
        removedOther = true;
      }
    }
    if (!existingGroups.includes(params.role)) {
      await client.send(
        new AdminAddUserToGroupCommand({
          UserPoolId: params.userPoolId,
          Username: params.username,
          GroupName: params.role,
        }),
      );
    }
    if (removedOther) {
      await client.send(
        new AdminUserGlobalSignOutCommand({
          UserPoolId: params.userPoolId,
          Username: params.username,
        }),
      );
    }
  }

  const auth = await client.send(
    new AdminInitiateAuthCommand({
      UserPoolId: params.userPoolId,
      ClientId: params.clientId,
      AuthFlow: "ADMIN_USER_PASSWORD_AUTH",
      AuthParameters: {
        USERNAME: params.username,
        PASSWORD: params.password,
      },
    }),
  );
  const idToken = auth?.AuthenticationResult?.IdToken;
  if (typeof idToken !== "string" || !idToken) {
    throw new Problem("Could not start demo session", 500);
  }
  const accessToken =
    typeof auth?.AuthenticationResult?.AccessToken === "string"
      ? auth.AuthenticationResult.AccessToken
      : undefined;
  const refreshToken =
    typeof auth?.AuthenticationResult?.RefreshToken === "string"
      ? auth.AuthenticationResult.RefreshToken
      : undefined;
  return {
    idToken,
    ...(accessToken ? { accessToken } : {}),
    ...(refreshToken ? { refreshToken } : {}),
  };
}

export async function ensureGuestIdentity(
  client: SendClient,
  params: EnsureGuestIdentityParams,
): Promise<{ idToken: string; accessToken?: string; refreshToken?: string }> {
  return ensureRoleIdentity(client, {
    userPoolId: params.userPoolId,
    clientId: params.clientId,
    password: params.password,
    guestScope: params.guestScope ?? GUEST_SCOPE,
    username: GUEST_USER,
    email: "guest-demo@blanketrun.local",
    role: "volunteer",
  });
}

export async function ensureDemoIdentity(
  client: SendClient,
  params: EnsureDemoIdentityParams,
): Promise<{
  idToken: string;
  accessToken?: string;
  refreshToken?: string;
  role: Role;
  username: string;
  scope: string;
}> {
  if (!ROLE_SET.has(params.role)) {
    throw new Problem("Invalid demo role", 422);
  }
  const username = DEMO_USERS[params.role];
  const scope = params.guestScope ?? GUEST_SCOPE;
  const tokens = await ensureRoleIdentity(client, {
    userPoolId: params.userPoolId,
    clientId: params.clientId,
    password: params.password,
    guestScope: scope,
    username,
    email: `${username}@blanketrun.local`,
    role: params.role,
    siteIds: params.siteIds,
  });
  return { ...tokens, role: params.role, username, scope };
}

export interface PublicVolunteerSignupParams {
  userPoolId: string;
  publicScope: string;
  enabled: boolean;
  raw: unknown;
}

export async function publicVolunteerSignup(
  client: SendClient,
  params: PublicVolunteerSignupParams,
): Promise<{ ok: true; username: string; role: "volunteer"; scope: string }> {
  if (params.enabled !== true || !params.userPoolId) {
    throw new Problem("Public signup disabled", 403);
  }

  const { orgId, cityCode } = parseScope(params.publicScope);
  const input =
    params.raw && typeof params.raw === "object"
      ? (params.raw as Record<string, unknown>)
      : {};

  // Strictly ignore any client-supplied role, orgId, cityCode, siteIds, or emailVerified.
  const username = validateUsername(String(input.username ?? ""));
  if (isReservedUsername(username)) {
    throw new Problem("That username is reserved", 422);
  }
  const email = String(input.email ?? "");
  const password = String(input.password ?? "");

  const created = await createCognitoUserSafely(client, {
    userPoolId: params.userPoolId,
    username,
    email,
    password,
    orgId,
    cityCode,
    role: "volunteer",
    emailVerified: false,
  });

  return {
    ok: true,
    username: created.username,
    role: "volunteer",
    scope: `${orgId}#${cityCode}`,
  };
}
