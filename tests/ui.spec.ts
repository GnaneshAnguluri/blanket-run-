import { test, expect, type Page } from "@playwright/test";

if (process.env.PW_CHANNEL) {
  test.use({ launchOptions: { channel: process.env.PW_CHANNEL } });
}

const BASE_URL = "http://127.0.0.1:5185";

async function useLocalActor(page: Page, user: string, room: string) {
  await page.route("**/api/**", (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        "x-lab": room,
        "x-user": user,
      },
    }),
  );
  await page.addInitScript((u) => {
    sessionStorage.user = u;
  }, user);
}

test("public homepage, auth routes, legacy redirects, and 404 map cleanly", async ({ page }) => {
  await page.goto(BASE_URL + "/");
  await expect(page.getByRole("heading", { name: "Warmth Begins With One Blanket." })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(BASE_URL + "/login");
  await expect(page.getByRole("heading", { name: /Choose demo profile|Sign in/ })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto(BASE_URL + "/signup");
  await expect(page.getByRole("heading", { name: "Create volunteer account" })).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);

  await page.goto(BASE_URL + "/invite");
  await expect(page.getByRole("heading", { name: "Accept invitation" })).toBeVisible();
  await expect(page).toHaveURL(/\/invite$/);

  // Legacy path normalizes to canonical /app/route
  await page.goto(BASE_URL + "/route");
  await expect(page).toHaveURL(/\/app\/route$/);

  // Unknown path renders honest 404
  await page.goto(BASE_URL + "/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("dispatch and lab", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (e) => pageErrors.push(e));
  await page.goto(BASE_URL + "/app");
  await expect(page.getByText("Operations overview")).toBeVisible();
  await page.getByRole("button", { name: "Verify" }).click();
  await page.getByText("20 volunteers").click();
  await expect(page.getByText(/1 successful · 19 conflicts/)).toBeVisible();
  await expect(
    page.getByText(/6 units redirected · 0 audit errors/),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE_URL + "/app/route");
  await expect(page.getByText("My stops")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(pageErrors, `Unexpected page errors: ${pageErrors.map((e) => e.message).join("; ")}`).toHaveLength(0);
});

test("intake, offline pickup, reconnect and verified delivery", async ({
  page,
  context,
}) => {
  const room = "lab-" + crypto.randomUUID();
  let activeUser = "Karthik";
  await page.route("**/api/**", (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        "x-lab": room,
        "x-user": activeUser,
      },
    }),
  );

  // Admin logs intake first (role separation: volunteers cannot log intake).
  await page.addInitScript(() => {
    sessionStorage.user = "Karthik";
  });
  await page.goto(BASE_URL + "/app/intake");
  await page.getByRole("button", { name: "Create bundles" }).click();
  await expect(page.getByText(/Changes saved/)).toBeVisible();

  // Switch to volunteer Dev to claim, pick up offline, reconnect, and deliver with PIN 2468.
  activeUser = "Dev";
  await page.evaluate(() => {
    sessionStorage.user = "Dev";
  });
  await page.goto(BASE_URL + "/app/route");
  const firstClaimBtn = page
    .getByRole("button", { name: "Claim", exact: true })
    .first();
  await firstClaimBtn.click();
  await expect(page.getByText(/Pickup reserved/)).toBeVisible();
  const hkCard = page.locator("section", { hasText: "HK-BL-01" });
  await expect(hkCard.getByRole("button", { name: "Confirm pickup" })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Offline", { exact: true })).toBeVisible();
  await hkCard.getByRole("button", { name: "Confirm pickup" }).click();
  await expect(page.getByText(/1 pending/)).toBeVisible();
  await context.setOffline(false);
  await expect(hkCard.getByRole("button", { name: "Start delivery" })).toBeVisible({
    timeout: 10000,
  });
  await hkCard.getByRole("button", { name: "Start delivery" }).click();
  await hkCard.getByPlaceholder("4 digits").fill("2468");
  await hkCard.getByRole("button", { name: "Confirm delivery" }).click();
  await expect(page.getByRole("tab", { name: /History \(1\)/ })).toBeVisible();
});

test("admin journey: Karthik accesses Users, Sites, and Audit verify", async ({
  page,
}) => {
  const room = "lab-" + crypto.randomUUID();
  await useLocalActor(page, "Karthik", room);
  await page.goto(BASE_URL + "/app/users");
  await expect(page.getByText(/Karthik|Users/i).first()).toBeVisible();
  await page.goto(BASE_URL + "/app/sites");
  await expect(page.getByText(/Hauz Khas Hub|Sites/i).first()).toBeVisible();
  await page.goto(BASE_URL + "/app/audit");
  await expect(page.getByText(/Audit/i).first()).toBeVisible();
});

test("coordinator journey: Ananya operates dashboard but /audit is restricted", async ({
  page,
}) => {
  const room = "lab-" + crypto.randomUUID();
  await useLocalActor(page, "Ananya", room);
  await page.goto(BASE_URL + "/app");
  await expect(page.getByText(/Overview|Operations/i).first()).toBeVisible();
  await page.goto(BASE_URL + "/app/audit");
  await expect(page.getByText(/Access restricted/i)).toBeVisible();
});

test("point manager journey: Vikram sees assigned points and /users is restricted", async ({
  page,
}) => {
  const room = "lab-" + crypto.randomUUID();
  await useLocalActor(page, "Vikram", room);
  await page.goto(BASE_URL + "/app/intake");
  await expect(
    page.locator("section").filter({ hasText: /Hauz Khas Hub|Green Park Depot/i }).first(),
  ).toBeVisible();
  await expect(page.locator("section", { hasText: "Lajpat Donation Desk" })).toHaveCount(0);
  await page.goto(BASE_URL + "/app/users");
  await expect(page.getByText(/Access restricted/i)).toBeVisible();
});

test("shelter staff journey: Meera sees assigned shelters and /intake is restricted", async ({
  page,
}) => {
  const room = "lab-" + crypto.randomUUID();
  await useLocalActor(page, "Meera", room);
  await page.goto(BASE_URL + "/app/shelters");
  await expect(
    page.locator("section").filter({ hasText: /Asha Night Shelter|Savera Home/i }).first(),
  ).toBeVisible();
  await expect(page.locator("section", { hasText: "Udaan House" })).toHaveCount(0);
  await expect(page.locator("section", { hasText: "Seva Centre" })).toHaveCount(0);
  await page.goto(BASE_URL + "/app/intake");
  await expect(page.getByText(/Access restricted/i)).toBeVisible();
});

test("suspended user journey sees blocked message", async ({ page }) => {
  const room = "lab-" + crypto.randomUUID();
  await useLocalActor(page, "SuspendedUser", room);
  await page.goto(BASE_URL + "/app");
  await expect(page.getByText(/suspended|revoked|blocked|Contact an administrator/i).first()).toBeVisible();
});

test("mobile 390x844 has zero horizontal overflow across key routes", async ({
  page,
}) => {
  const room = "lab-" + crypto.randomUUID();
  await useLocalActor(page, "Karthik", room);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/login", "/app", "/app/intake", "/app/route", "/app/shelters", "/app/sites", "/app/users", "/app/audit"]) {
    await page.goto(BASE_URL + path);
    await expect(page.locator("body")).toBeVisible();
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scrollWidth, `Horizontal overflow on ${path}`).toBeLessThanOrEqual(390);
  }
});
