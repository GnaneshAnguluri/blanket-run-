import test from "node:test";
import assert from "node:assert/strict";
import { resolveRoute, sanitizeNextPath } from "../frontend/routes.ts";

test("canonical public, auth, and workspace routes resolve distinctly", () => {
  assert.deepEqual(resolveRoute("/"), { kind: "landing" });
  assert.deepEqual(resolveRoute("/login"), { kind: "auth", mode: "signin" });
  assert.deepEqual(resolveRoute("/signup"), { kind: "auth", mode: "signup" });
  assert.deepEqual(resolveRoute("/invite"), { kind: "auth", mode: "invite" });
  assert.deepEqual(resolveRoute("/app"), { kind: "app", key: "overview" });
  assert.deepEqual(resolveRoute("/app/intake"), { kind: "app", key: "intake" });
  assert.deepEqual(resolveRoute("/app/route"), { kind: "app", key: "route" });
  assert.deepEqual(resolveRoute("/app/shelters"), { kind: "app", key: "shelters" });
  assert.deepEqual(resolveRoute("/app/weather"), { kind: "app", key: "weather" });
  assert.deepEqual(resolveRoute("/app/distribution"), { kind: "app", key: "distribution" });
  assert.deepEqual(resolveRoute("/app/analytics"), { kind: "app", key: "analytics" });
  assert.deepEqual(resolveRoute("/app/sites"), { kind: "app", key: "sites" });
  assert.deepEqual(resolveRoute("/app/users"), { kind: "app", key: "users" });
  assert.deepEqual(resolveRoute("/app/audit"), { kind: "app", key: "audit" });
  assert.deepEqual(resolveRoute("/app/profile"), { kind: "app", key: "profile" });
});

test("legacy aliases redirect cleanly to canonical paths and invite tokens route to /invite", () => {
  assert.deepEqual(resolveRoute("/home"), { kind: "landing", redirect: "/" });
  assert.deepEqual(resolveRoute("/welcome"), { kind: "landing", redirect: "/" });
  assert.deepEqual(resolveRoute("/signin"), { kind: "auth", mode: "signin", redirect: "/login" });
  assert.deepEqual(resolveRoute("/login", "?invite=abc"), {
    kind: "auth",
    mode: "invite",
    redirect: "/invite?invite=abc",
  });
  assert.deepEqual(resolveRoute("/route"), { kind: "app", key: "route", redirect: "/app/route" });
  assert.deepEqual(resolveRoute("/shelter"), { kind: "app", key: "shelters", redirect: "/app/shelters" });
  assert.deepEqual(resolveRoute("/needs"), { kind: "app", key: "shelters", redirect: "/app/shelters" });
  assert.deepEqual(resolveRoute("/app/overview"), { kind: "app", key: "overview", redirect: "/app" });
});

test("unknown paths return 404 and sanitizeNextPath prevents open redirects", () => {
  assert.deepEqual(resolveRoute("/missing-page"), { kind: "not_found", path: "/missing-page" });
  assert.equal(sanitizeNextPath("/app/weather"), "/app/weather");
  assert.equal(sanitizeNextPath("https://evil.example"), "/app");
  assert.equal(sanitizeNextPath("//evil.example/app"), "/app");
  assert.equal(sanitizeNextPath("/login"), "/app");
  assert.equal(sanitizeNextPath(null), "/app");
});
