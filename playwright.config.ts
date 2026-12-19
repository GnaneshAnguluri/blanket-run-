import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/ui.spec.ts",
  webServer: {
    command:
      "npm run dev -- --host 127.0.0.1 --port 5185 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5185",
    timeout: 20000,
  },
});
