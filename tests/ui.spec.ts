import { test, expect } from "@playwright/test";
test.use({ launchOptions: { channel: "chrome" } });
test("dispatch and lab", async ({ page }) => {
  page.on("pageerror", (e) => console.error(e));
  await page.goto("http://127.0.0.1:5185");
  await expect(page.getByText("Operations overview")).toBeVisible();
  await page.getByRole("button", { name: "Verify" }).click();
  await page.getByText("20 volunteers").click();
  await expect(page.getByText(/1 successful · 19 conflicts/)).toBeVisible();
  await expect(
    page.getByText(/6 units redirected · 0 audit errors/),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:5185/route");
  await expect(page.getByText("My stops")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("intake, offline pickup, reconnect and verified delivery", async ({
  page,
  context,
}) => {
  const room = "lab-" + crypto.randomUUID();
  await page.route("**/api/**", (route) =>
    route.continue({
      headers: { ...route.request().headers(), "x-lab": room },
    }),
  );
  await page.goto("http://127.0.0.1:5185/intake");
  await page.getByRole("button", { name: "Create bundles" }).click();
  await expect(page.getByText(/Changes saved/)).toBeVisible();
  await page.getByRole("button", { name: "My route" }).click();
  await page
    .getByRole("button", { name: "Claim", exact: true })
    .first()
    .click();
  await expect(page.getByText("Confirm pickup")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Offline", { exact: true })).toBeVisible();
  await page.getByText("Confirm pickup").click();
  await expect(page.getByText(/1 pending/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Start delivery")).toBeVisible({
    timeout: 10000,
  });
  await page.getByText("Start delivery").click();
  await page.getByPlaceholder("4 digits").fill("2468");
  await page.getByText("Confirm delivery").click();
  await expect(page.getByText(/Claim a matched pickup/)).toBeVisible();
});
