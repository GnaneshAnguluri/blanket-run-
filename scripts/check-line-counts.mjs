import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const MAX_LINES = 300;
const ROOT = process.cwd();

const STRICT_WEATHER_FILES = [
  "packages/weather-types.ts",
  "packages/weather-policy.ts",
  "scripts/check-line-counts.mjs",
  "backend/src/weather",
  "frontend/styles",
  "frontend/components",
  "frontend/main.tsx",
  "frontend/Map.tsx",
  "frontend/style.css",
  "tests/weather-client.test.ts",
  "tests/weather-engines.test.ts",
  "tests/weather-api.test.ts",
];

const IGNORE_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  ".local",
  "test-results",
  "playwright-report",
  ".aws-sam",
]);

function collectFiles(targetPath) {
  if (!existsSync(targetPath)) return [];
  const entries = [];
  let isDir = false;
  try {
    const list = readdirSync(targetPath, { withFileTypes: true });
    isDir = true;
    for (const item of list) {
      if (IGNORE_DIRS.has(item.name)) continue;
      entries.push(...collectFiles(join(targetPath, item.name)));
    }
  } catch {
    if (!isDir) entries.push(targetPath);
  }
  return entries;
}

function countLines(filePath) {
  const text = readFileSync(filePath, "utf8");
  if (!text.length) return 0;
  return text.split(/\r?\n/).length;
}

const strictTargets = new Set();
for (const entry of STRICT_WEATHER_FILES) {
  for (const file of collectFiles(join(ROOT, entry))) {
    if (/\.(ts|tsx|js|mjs|css|yaml)$/.test(file)) {
      strictTargets.add(relative(ROOT, file).replace(/\\/g, "/"));
    }
  }
}

const violations = [];
for (const rel of [...strictTargets].sort()) {
  const lines = countLines(join(ROOT, rel));
  if (lines > MAX_LINES) {
    violations.push({ file: rel, lines });
  }
}

if (violations.length > 0) {
  console.error(`Line-count check FAILED (limit: ${MAX_LINES} lines):`);
  for (const v of violations) {
    console.error(`  ${v.lines} lines  ${v.file}`);
  }
  process.exit(1);
}

console.log(
  `Line-count check PASSED (${strictTargets.size} weather/new modules all <= ${MAX_LINES} lines).`,
);
