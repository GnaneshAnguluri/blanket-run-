import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { type Person } from "../packages/shared.ts";
import { seed } from "../backend/src/domain.ts";
import { computeOrgUsableBlanketStock } from "../backend/src/weather/demand.ts";
import { buildOrgWeatherSummary } from "../backend/src/weather/service.ts";
import { MemoryWeatherStore } from "../backend/src/weather/persistence.ts";
import {
  NO_FORECAST_MESSAGE,
  formatRefreshSummary,
  weatherStatusDescription,
  weatherStatusLabel,
} from "../frontend/components/ui/labels.ts";

test("computeOrgUsableBlanketStock counts only unallocated clean Blankets at active points", () => {
  const s = seed("org-stock-test");
  // Reset seeded lots to a known deterministic set
  s.lots = [
    { id: "L1", scope: s.scope, site: "0", item: "Blanket", size: "Any", warmth: 4, qty: 20, condition: "Good", status: "active" },
    { id: "L2", scope: s.scope, site: "2", item: "Blanket", size: "Any", warmth: 3, qty: 15, condition: "New", status: "active" },
    { id: "L3", scope: s.scope, site: "0", item: "Blanket", size: "Any", warmth: 3, qty: 10, condition: "Needs wash", status: "active" },
    { id: "L4", scope: s.scope, site: "0", item: "Jacket", size: "L", warmth: 3, qty: 12, condition: "Good", status: "active" },
    { id: "L5", scope: s.scope, site: "0", item: "Blanket", size: "Any", warmth: 3, qty: 8, condition: "Good", status: "archived" },
  ];
  s.claims = [
    { id: "C1", scope: s.scope, lot: "L1", need: "N0", user: "Dev", qty: 5, status: "Reserved", expires: Date.now() + 60_000, created: Date.now(), surplus: 0 },
  ];
  // Mark hub 2 inactive — its 15 blankets must be excluded
  const hub2 = s.sites.find((x) => x.id === "2")!;
  hub2.status = "inactive";

  assert.equal(computeOrgUsableBlanketStock(s), 15);
});

test("buildOrgWeatherSummary exposes authoritative orgUsableBlanketStock even with zero shelters", async () => {
  const s = seed("org-summary-test");
  const expected = computeOrgUsableBlanketStock(s);
  const store = new MemoryWeatherStore();
  const coordinator: Person = { id: "Ananya", role: "coordinator", scope: s.scope, status: "active" };

  const summary = await buildOrgWeatherSummary(s, coordinator, store);
  assert.equal(summary.stats.orgUsableBlanketStock, expected);

  // Also verify zero-shelter scope still reports backend org stock cleanly
  const staffNoSites: Person = { id: "Meera", role: "shelter_staff", scope: s.scope, siteIds: [], status: "active" };
  const emptySummary = await buildOrgWeatherSummary(s, staffNoSites, store);
  assert.equal(emptySummary.shelters.length, 0);
  assert.equal(emptySummary.stats.orgUsableBlanketStock, expected);
});

test("weather terminology helpers present clear user-facing copy", () => {
  assert.equal(weatherStatusLabel("fresh"), "Updated");
  assert.equal(weatherStatusLabel("stale"), "Outdated");
  assert.equal(weatherStatusLabel("unavailable"), "Unavailable");
  assert.equal(weatherStatusLabel("invalid"), "Invalid data");

  assert.match(weatherStatusDescription("stale"), /outdated/i);
  assert.match(weatherStatusDescription("invalid", "bad_payload"), /could not be validated/i);
  assert.match(weatherStatusDescription("unavailable", "missing_coords"), /coordinates/i);
  assert.doesNotMatch(weatherStatusDescription("fresh"), /\bfresh\b/i);

  const msg = formatRefreshSummary({
    scope: "demo",
    total: 4,
    fetched: 3,
    cacheHits: 1,
    dedupSaved: 2,
    skipped: 0,
    failed: 0,
    missingCoords: 0,
  });
  assert.match(msg, /3 shelters updated/);
  assert.match(msg, /1 result reused from cache/);
  assert.match(msg, /2 duplicate requests avoided/);
  assert.doesNotMatch(msg, /dedup saved|refresh done|missing coords/i);
  assert.match(NO_FORECAST_MESSAGE, /not available yet/i);
});

test("distinct dashboards, shelter-detail role guards, and distribution route stay wired", () => {
  const dashboardSrc = readFileSync("frontend/components/DashboardView.tsx", "utf8");
  assert.match(dashboardSrc, /if \(role === "admin"\)/);
  assert.match(dashboardSrc, /<AdminDashboard/);
  assert.match(dashboardSrc, /onPlanSupply=\{\(\) => onNavigate\("distribution"\)\}/);

  const detailSrc = readFileSync("frontend/components/ShelterDetailView.tsx", "utf8");
  assert.match(detailSrc, /canPlanSupply &&/);
  assert.match(detailSrc, /onNavigate\("distribution"\)/);
  assert.doesNotMatch(detailSrc, /onNavigate\("analytics"\)/);
  assert.match(detailSrc, /canEditSite &&/);

  const mainSrc = readFileSync("frontend/main.tsx", "utf8");
  assert.match(mainSrc, /key:\s*"distribution",\s*path:\s*APP_PATHS\.distribution/);
  assert.match(mainSrc, /distribution:\s*isPrivileged/);
  assert.match(mainSrc, /routeKey === "distribution" && <DistributionPlanner/);

  const coordWxSrc = readFileSync("frontend/components/weather/CoordinatorWeatherView.tsx", "utf8");
  assert.match(coordWxSrc, /summary\.stats\.orgUsableBlanketStock/);
  assert.doesNotMatch(coordWxSrc, /summary\.shelters\[0\]/);
  assert.doesNotMatch(coordWxSrc, /<th>Freshness<\/th>/);
  assert.doesNotMatch(coordWxSrc, /Refreshing\.\.\./);

  const adminWxSrc = readFileSync("frontend/components/weather/AdminWeatherPanel.tsx", "utf8");
  assert.match(adminWxSrc, /weatherStatusDescription\(/);
  assert.doesNotMatch(adminWxSrc, /<th>Last success<\/th>/);
});
