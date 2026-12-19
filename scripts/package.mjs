import { copyFileSync, writeFileSync } from "node:fs";
copyFileSync(
  "node_modules/@cedar-policy/cedar-wasm/nodejs/cedar_wasm_bg.wasm",
  "backend/dist/cedar_wasm_bg.wasm",
);
writeFileSync(
  "backend/dist/package.json",
  JSON.stringify({ type: "commonjs" }),
);
const { handler } = await import("../backend/dist/index.js");
if (typeof handler !== "function") throw Error("Missing Lambda entrypoint");
