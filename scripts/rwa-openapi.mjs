#!/usr/bin/env node
/**
 * Keeps a committed snapshot of the RWA backend's OpenAPI spec
 * (api-contract/rwaApi.openapi.yaml) and checks the live spec against it.
 *
 *   npm run sync:rwa-openapi    # replace the snapshot with the live spec
 *   npm run check:rwa-openapi   # fail on breaking changes to endpoints we use
 *
 * `check` needs the oasdiff CLI (https://github.com/oasdiff/oasdiff) on PATH,
 * or its path in OASDIFF. CI installs a pinned release.
 *
 * When `check` fails: run `sync:rwa-openapi`, read the snapshot diff, update
 * the Zod schemas the change affects, and commit both.
 *
 * RWA_OPENAPI_URL overrides the spec location (default: the test backend,
 * where backend changes land first).
 */
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const DEFAULT_URL = "https://test-api.rwa.equiteez.com/openapi.yaml";
const url = process.env.RWA_OPENAPI_URL?.trim() || DEFAULT_URL;
const snapshotPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../api-contract/rwaApi.openapi.yaml"
);
// oasdiff severity overrides, one "<check-id> ERR|WARN|INFO" per line, no comments
// allowed (ids: `oasdiff checks changelog`). The backend spec marks most
// response fields optional while the app's Zod schemas require many of them,
// so removing an "optional" response field is treated as breaking.
const severityLevelsPath = resolve(
  dirname(snapshotPath),
  "oasdiff-severity-levels.txt"
);
const oasdiff = process.env.OASDIFF?.trim() || "oasdiff";

/**
 * Every backend path the app calls (app/lib/apis/rwa, AuthProvider, the trade
 * route's launch hook). Add a path here when the app starts using one.
 */
const CONSUMED_PATHS = [
  "/api/v1/assets",
  "/api/v1/assets/highlights",
  "/api/v1/assets/{token_address}/orderbook",
  "/api/v1/assets/{token_address}/launch",
  "/api/v1/wallets/{wallet_address}",
  "/api/v1/wallets/{wallet_address}/portfolio",
  "/api/v1/wallets/{wallet_address}/portfolio/history",
  "/api/v1/wallets/{wallet_address}/activity/summary",
  "/api/v1/wallets/{wallet_address}/transactions",
  "/api/v1/wallets/{wallet_address}/bridge/deposits",
  "/api/v1/wallets/{wallet_address}/orders",
  "/api/v1/wallets/{wallet_address}/notifications",
  "/api/v1/wallets/{wallet_address}/notifications/summary",
  "/api/v1/wallets/{wallet_address}/notifications/read",
  "/api/v1/auth/challenge",
  "/api/v1/auth/verify",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
];

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matchPath = `^(${CONSUMED_PATHS.map(escapeRegExp).join("|")})$`;

const fail = (message) => {
  console.error(`rwa-openapi: ${message}`);
  process.exit(1);
};

const isGitHubActions = Boolean(process.env.GITHUB_ACTIONS);

/** Top-level path keys, read from the spec's two-space-indented `paths:` block. */
const specPaths = (yaml) => {
  const block = yaml.split(/^paths:\s*$/m)[1]?.split(/^\S/m)[0] ?? "";

  return new Set(
    [...block.matchAll(/^ {2}(\/[^:\s]*):\s*$/gm)].map(([, path]) => path)
  );
};

const fetchLiveSpec = async () => {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    fail(`could not reach ${url}: ${error.message}`);
  }
  if (!response.ok) fail(`${url} answered HTTP ${response.status}.`);

  const text = await response.text();
  if (!/^openapi:\s*["']?3\./m.test(text))
    fail(`${url} did not return an OpenAPI 3 document.`);

  return text;
};

const readSnapshot = () => {
  try {
    return readFileSync(snapshotPath, "utf8");
  } catch {
    return null;
  }
};

const missingConsumedPaths = (yaml) => {
  const paths = specPaths(yaml);

  return CONSUMED_PATHS.filter((path) => !paths.has(path));
};

const runOasdiff = (args) => {
  const result = spawnSync(oasdiff, args, { encoding: "utf8" });
  if (result.error) {
    fail(
      `could not run oasdiff (${result.error.message}). Install it or set OASDIFF.`
    );
  }

  return result;
};

const sync = async () => {
  const live = await fetchLiveSpec();
  const missing = missingConsumedPaths(live);
  if (missing.length) {
    console.warn(
      `rwa-openapi: the live spec has no ${missing.join(", ")}. The app still calls them.`
    );
  }

  if (readSnapshot() === live) {
    console.log("rwa-openapi: no changes.");
    return;
  }

  writeFileSync(snapshotPath, live);
  console.log(
    `rwa-openapi: updated api-contract/rwaApi.openapi.yaml from ${url}. Review the diff and the Zod schemas it affects.`
  );
};

const check = async () => {
  const snapshot = readSnapshot();
  if (!snapshot) fail("no snapshot yet; run `npm run sync:rwa-openapi`.");

  const missingInSnapshot = missingConsumedPaths(snapshot);
  if (missingInSnapshot.length) {
    fail(
      `CONSUMED_PATHS lists paths the snapshot does not have: ${missingInSnapshot.join(", ")}.`
    );
  }

  const live = await fetchLiveSpec();
  if (live === snapshot) {
    console.log("rwa-openapi: the live spec matches the snapshot.");
    return;
  }

  const liveFile = join(
    mkdtempSync(join(tmpdir(), "rwa-openapi-")),
    "live.yaml"
  );
  writeFileSync(liveFile, live);

  const changelog = runOasdiff([
    "changelog",
    snapshotPath,
    liveFile,
    "--match-path",
    matchPath,
    "--severity-levels",
    severityLevelsPath,
    "--format",
    "markdown",
  ]);
  if (changelog.status !== 0) {
    fail(
      `oasdiff changelog exited with ${changelog.status}: ${changelog.stderr.trim()}`
    );
  }
  const changelogText = changelog.stdout.trim();

  const breaking = runOasdiff([
    "breaking",
    snapshotPath,
    liveFile,
    "--match-path",
    matchPath,
    "--severity-levels",
    severityLevelsPath,
    "--fail-on",
    "ERR",
    "--format",
    isGitHubActions ? "githubactions" : "text",
  ]);
  if (breaking.stdout.trim()) console.log(breaking.stdout.trim());
  if (breaking.stderr.trim()) console.error(breaking.stderr.trim());

  const hasBreakingChanges = breaking.status === 1;
  if (breaking.status !== 0 && !hasBreakingChanges) {
    fail(`oasdiff exited with ${breaking.status}.`);
  }

  const summary = [
    "## RWA backend OpenAPI spec",
    "",
    hasBreakingChanges
      ? "**Breaking changes on endpoints the app uses.** Run `npm run sync:rwa-openapi`, update the affected Zod schemas, and commit both."
      : "The live spec differs from the snapshot, with no breaking change on endpoints the app uses. Run `npm run sync:rwa-openapi` to refresh it.",
    "",
    changelogText || "_No changes on endpoints the app uses._",
    "",
  ].join("\n");

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  } else {
    console.log(`\n${summary}`);
  }

  if (hasBreakingChanges) process.exit(1);
};

const command = process.argv[2];
if (command === "sync") await sync();
else if (command === "check") await check();
else fail("usage: rwa-openapi.mjs sync|check");
