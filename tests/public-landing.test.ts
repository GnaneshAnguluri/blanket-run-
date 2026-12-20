import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "../backend/src/domain.ts";
import { listPublicCollectionCentres } from "../backend/src/public.ts";
import { JOURNEY_STAGES, LANDING_COPY } from "../frontend/i18n/landing.ts";
import { ROLE_I18N, ITEM_I18N, STATUS_I18N } from "../frontend/i18n/glossary.ts";

test("listPublicCollectionCentres returns only active points with sanitized public fields", () => {
  const s = seed("public-centres-test");
  // Add an inactive point, an archived point, and a point with missing coordinates
  s.sites.push(
    { id: "p-inactive", scope: s.scope, name: "Inactive Hub", ward: "Test", kind: "point", status: "inactive", lat: 28.55, lng: 77.2 },
    { id: "p-archived", scope: s.scope, name: "Archived Hub", ward: "Test", kind: "point", status: "archived", lat: 28.56, lng: 77.21 },
    { id: "p-nocoords", scope: s.scope, name: "Address Only Hub", ward: "Central", address: "12 Relief Rd", kind: "point", status: "active", lat: Number.NaN, lng: 77.22 },
  );

  const centres = listPublicCollectionCentres(s);
  assert.ok(centres.length >= 4);
  assert.ok(!centres.some((c) => c.id === "p-inactive"));
  assert.ok(!centres.some((c) => c.id === "p-archived"));
  // Never includes shelters
  const shelterIds = new Set(s.sites.filter((x) => x.kind === "shelter").map((x) => x.id));
  assert.ok(!centres.some((c) => shelterIds.has(c.id)));

  // Missing coordinates handled honestly
  const noCoords = centres.find((c) => c.id === "p-nocoords");
  assert.ok(noCoords);
  assert.equal(noCoords.hasCoordinates, false);
  assert.equal(noCoords.lat, null);
  assert.equal(noCoords.lng, null);
  assert.equal(noCoords.address, "12 Relief Rd");

  // Strictly sanitized keys only (no stock, lots, history, or private fields)
  for (const c of centres) {
    assert.equal(c.status, "active");
    for (const forbidden of ["lots", "qty", "history", "occupancy", "needs"]) {
      assert.equal(forbidden in c, false);
    }
  }
});

test("landing copy and i18n glossary provide complete English and Hindi entries", () => {
  assert.equal(JOURNEY_STAGES.length, 8);
  for (const stage of JOURNEY_STAGES) {
    assert.ok(stage.title[0].trim().length > 0);
    assert.ok(stage.title[1].trim().length > 0);
    assert.ok(stage.summary[0].trim().length > 0);
    assert.ok(stage.summary[1].trim().length > 0);
    assert.equal(stage.bullets.length, 3);
    for (const [en, hi] of stage.bullets) {
      assert.ok(en.trim().length > 0 && hi.trim().length > 0);
    }
  }
  assert.equal(LANDING_COPY.hero.headline[0], "Warmth Begins With One Blanket.");
  assert.ok(LANDING_COPY.hero.headline[1].length > 0);

  // Confirm all 5 human roles are localized (no donor role)
  for (const r of ["admin", "coordinator", "point_manager", "shelter_staff", "volunteer"]) {
    assert.ok(ROLE_I18N[r]?.[0] && ROLE_I18N[r]?.[1]);
  }
  assert.equal("donor" in ROLE_I18N, false);

  // Key glossary checks
  assert.equal(ITEM_I18N.Blanket[1], "कंबल");
  assert.equal(STATUS_I18N.Delivered[1], "वितरित");
  assert.equal(STATUS_I18N.fresh[1], "अद्यतन");
  assert.equal(STATUS_I18N.stale[1], "पुराना");
});
