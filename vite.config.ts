import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { Memory, request, sweep } from "./backend/src/service";
import { Problem } from "./backend/src/domain";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
} from "node:fs";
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
        theme_color: "#101821",
        icons: [],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,svg,woff2}"] },
    }),
    {
      name: "local-board",
      configureServer(server) {
        const db = new Memory(),
          file = ".local/board.json";
        mkdirSync(".local", { recursive: true });
        if (existsSync(file)) {
          const { s, keys } = JSON.parse(readFileSync(file, "utf8"));
          db.boards.set(s.scope, s);
          db.keys = new Map(keys);
        }
        const write = db.write.bind(db);
        db.write = async (old, next, k, r) => {
          await write(old, next, k, r);
          if (old.scope === "demo") {
            writeFileSync(
              file + ".tmp",
              JSON.stringify({
                s: db.boards.get("demo"),
                keys: [...db.keys].filter(([k]) => k.startsWith("demo")),
              }),
            );
            renameSync(file + ".tmp", file);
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
          try {
            const scope = String(req.headers["x-lab"] || "demo");
            if (!/^(demo|lab-[a-f0-9-]{36})$/.test(scope))
              throw new Problem("Invalid workspace", 400);
            const p = {
              scope,
              id: String(req.headers["x-user"] || "Karthik"),
              role: "admin",
            };
            let raw = "";
            for await (const chunk of req) {
              raw += chunk;
              if (raw.length > 20000)
                throw new Problem("Request too large", 413);
            }
            const out = await request(
              db,
              p,
              req.url,
              raw ? JSON.parse(raw) : undefined,
              String(req.headers["idempotency-key"] || ""),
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
