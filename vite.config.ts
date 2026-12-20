import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import {
  Memory,
  acceptInvitationByToken,
  previewInvitationByToken,
  request,
  sweep,
} from "./backend/src/service.ts";
import { Problem, id as makeId } from "./backend/src/domain.ts";
import { listPublicCollectionCentres } from "./backend/src/public.ts";
import { normalizeState, type Person } from "./packages/shared.ts";
import { OpenMeteoClient } from "./backend/src/weather/client.ts";
import { MemoryWeatherStore } from "./backend/src/weather/persistence.ts";
import {
  dispatchWeatherRoute,
  loadWeatherMatchContext,
} from "./backend/src/weather/http.ts";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";

const MAX_LAB_BOARDS = 20;

export default defineConfig({
  server: {
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local/**"],
    },
  },
  esbuild: { jsx: "automatic" },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Blanket Run",
        short_name: "Blanket Run",
        theme_color: "#F6F5F2",
        icons: [],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,svg,woff2}"] },
    }),
    {
      name: "local-board",
      configureServer(server) {
        const db = new Memory();
        const weatherStore = new MemoryWeatherStore();
        const weatherClient = new OpenMeteoClient();
        const file = ".local/board.json";
        mkdirSync(".local", { recursive: true });
        if (existsSync(file)) {
          try {
            const parsed = JSON.parse(readFileSync(file, "utf8"));
            if (parsed?.s?.scope) {
              db.boards.set(parsed.s.scope, normalizeState(parsed.s));
              if (Array.isArray(parsed.keys)) db.keys = new Map(parsed.keys);
              if (Array.isArray(parsed.invites)) {
                db.invites = new Map(parsed.invites);
              }
            }
          } catch (e) {
            console.warn("Could not load .local/board.json, starting fresh:", (e as Error).message);
          }
        }
        const persist = () => {
          const demo = db.boards.get("demo");
          if (!demo) return;
          writeFileSync(
            file + ".tmp",
            JSON.stringify({
              s: demo,
              keys: [...db.keys].filter(([k]) => k.startsWith("demo")),
              invites: [...db.invites].filter(([, v]) => v.scope === "demo"),
            }),
          );
          renameSync(file + ".tmp", file);
        };
        const write = db.write.bind(db);
        db.write = async (old, next, k, r) => {
          await write(old, next, k, r);
          if (old.scope === "demo") persist();
        };
        const writeStateOnly = db.writeStateOnly.bind(db);
        db.writeStateOnly = async (old, next) => {
          await writeStateOnly(old, next);
          if (old.scope === "demo") persist();
        };
        const putInvite = db.putInvite.bind(db);
        db.putInvite = async (tokenHash, lookup) => {
          await putInvite(tokenHash, lookup);
          if (lookup.scope === "demo") persist();
        };

        const trimLabs = () => {
          const labKeys = [...db.boards.keys()].filter((k) =>
            k.startsWith("lab-"),
          );
          while (labKeys.length > MAX_LAB_BOARDS) {
            const oldest = labKeys.shift()!;
            db.boards.delete(oldest);
          }
        };

        const timer = setInterval(
          () => sweep(db, "demo").catch(console.error),
          15000,
        );
        server.httpServer?.on("close", () => clearInterval(timer));

        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith("/api/")) return next();
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          try {
            const scope = String(req.headers["x-lab"] || "demo");
            if (!/^(demo|lab-[a-f0-9-]{36})$/.test(scope)) {
              throw new Problem("Invalid workspace", 400);
            }
            if (scope.startsWith("lab-")) trimLabs();

            let raw = "";
            for await (const chunk of req) {
              raw += chunk;
              if (Buffer.byteLength(raw, "utf8") > 20000) {
                throw new Problem("Request too large", 413);
              }
            }
            let body: Record<string, unknown> | undefined;
            if (raw) {
              try {
                const parsed: unknown = JSON.parse(raw);
                if (
                  !parsed ||
                  typeof parsed !== "object" ||
                  Array.isArray(parsed)
                ) {
                  throw new Problem("JSON body must be an object", 400);
                }
                body = parsed as Record<string, unknown>;
              } catch (e) {
                if (e instanceof Problem) throw e;
                throw new Problem("Invalid JSON body", 400);
              }
            }

            const pathOnly = req.url.split("?")[0];
            if (pathOnly === "/api/public/centres" && req.method === "GET") {
              const publicState = await db.read("demo");
              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  centres: listPublicCollectionCentres(publicState),
                }),
              );
              return;
            }
            if (pathOnly === "/api/invitations/preview" && req.method === "POST") {
              const info = await previewInvitationByToken(
                db,
                String(body?.token || ""),
              );
              res.statusCode = 200;
              res.end(JSON.stringify(info));
              return;
            }
            if (pathOnly === "/api/invitations/accept" && req.method === "POST") {
              const pw = String(body?.password || "");
              if (pw.length < 10) {
                throw new Problem(
                  "Password must be at least 10 characters in local demo too",
                  422,
                );
              }
              const accepted = await acceptInvitationByToken(db, {
                token: String(body?.token || ""),
                username: String(body?.username || ""),
                displayName:
                  typeof body?.displayName === "string"
                    ? body.displayName
                    : undefined,
              });
              res.statusCode = 201;
              res.end(
                JSON.stringify({
                  ok: true,
                  username: accepted.user.id,
                  role: accepted.user.role,
                  scope: accepted.scope,
                }),
              );
              return;
            }
            if (pathOnly === "/api/signup" && req.method === "POST") {
              const username = String(body?.username || "").trim();
              const email = String(body?.email || "").trim().toLowerCase();
              const password = String(body?.password || "");
              if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
                throw new Problem("Username must be 3-32 valid characters", 422);
              }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                throw new Problem("Enter a valid email address", 422);
              }
              if (
                password.length < 10 ||
                !/[A-Z]/.test(password) ||
                !/[a-z]/.test(password) ||
                !/[0-9]/.test(password) ||
                !/[^A-Za-z0-9\s]/.test(password)
              ) {
                throw new Problem(
                  "Password must be at least 10 characters with upper, lower, number, and symbol",
                  422,
                );
              }
              const s = await db.read(scope);
              if (s.users.some((u) => u.id === username)) {
                throw new Problem("Username is already taken", 409);
              }
              const now = Date.now();
              const nextState = normalizeState(structuredClone(s));
              nextState.users.push({
                id: username,
                scope,
                email,
                displayName: username,
                role: "volunteer",
                siteIds: [],
                status: "active",
                createdAt: now,
                updatedAt: now,
                history: [
                  {
                    time: now,
                    user: username,
                    action: "public_signup",
                    after: { role: "volunteer", status: "active" },
                  },
                ],
              });
              nextState.version++;
              nextState.events.unshift({
                id: makeId(),
                time: now,
                user: username,
                category: "security",
                op: "public_signup",
                resource: username,
                detail: "public_signup · " + username + " · volunteer",
              });
              await db.writeStateOnly(s, nextState);
              res.statusCode = 201;
              res.end(
                JSON.stringify({ ok: true, username, role: "volunteer", scope }),
              );
              return;
            }

            const reqUser = String(req.headers["x-user"] || "Karthik");
            const current = await db.read(scope);
            const matchedUser = current.users.find((u) => u.id === reqUser);
            const p: Person = matchedUser
              ? {
                  scope,
                  id: matchedUser.id,
                  role: matchedUser.role,
                  siteIds: [...matchedUser.siteIds],
                  site: matchedUser.siteIds[0],
                  status: matchedUser.status,
                  displayName: matchedUser.displayName,
                  email: matchedUser.email,
                }
              : {
                  scope,
                  id: reqUser,
                  role: "volunteer",
                  siteIds: [],
                  status: "active",
                };

            const wx = await dispatchWeatherRoute({
              path: pathOnly,
              method: req.method,
              s: current,
              p,
              body,
              store: weatherStore,
              client: weatherClient,
            });
            if (wx) {
              res.statusCode = wx.status;
              res.end(JSON.stringify(wx));
              return;
            }
            const wxCtx =
              pathOnly === "/api/matches" ||
              pathOnly === "/api/claims" ||
              body?.op === "claim" ||
              body?.op === "reroute"
                ? await loadWeatherMatchContext(scope, weatherStore)
                : undefined;

            const out = await request(
              db,
              p,
              req.url,
              body,
              String(req.headers["idempotency-key"] || ""),
              wxCtx
                ? {
                    weatherMap: wxCtx.weatherMap,
                    weatherConfig: wxCtx.weatherConfig,
                  }
                : undefined,
            );
            res.statusCode = out.status;
            res.end(JSON.stringify(out));
          } catch (e) {
            res.statusCode = e instanceof Problem ? e.status : 500;
            res.end(JSON.stringify({ message: String((e as Error).message) }));
          }
        });
      },
    },
  ],
});
