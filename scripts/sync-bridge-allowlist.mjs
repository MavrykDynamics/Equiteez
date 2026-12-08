#!/usr/bin/env node
/**
 * Refreshes the committed snapshot of the Equiteez bridge allowlist
 * (app/consts/bridgeAllowlist.basenet.json) that `app/consts/usdtBridge.ts`
 * reads the direct WrapBridge and its tokens from.
 *
 * The admin host sends no CORS headers, so the app cannot read the list at
 * runtime; contract changes reach the app through this file and a deploy.
 *
 *   npm run sync:bridge-allowlist
 *   BRIDGE_ALLOWLIST_URL=https://… npm run sync:bridge-allowlist
 */
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";

const DEFAULT_URL =
  "https://test.eqtz-admin.equiteez.com/equiteez-bridge-allowlist-basenet.json";
const url = process.env.BRIDGE_ALLOWLIST_URL?.trim() || DEFAULT_URL;
const target = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../app/consts/bridgeAllowlist.basenet.json"
);

const fail = (message) => {
  console.error(`sync-bridge-allowlist: ${message}`);
  process.exit(1);
};

const isNonEmptyStringArray = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((item) => typeof item === "string" && item.length > 0);

const response = await fetch(url, { headers: { accept: "application/json" } });
if (!response.ok) fail(`${url} answered HTTP ${response.status}.`);

let allowlist;
try {
  allowlist = await response.json();
} catch {
  fail(`${url} did not return JSON.`);
}

// Shape checks only; app/consts/usdtBridge.ts validates the details and
// fails the build if the USDT → wUSDT pair is missing.
if (allowlist?.schema_version !== 1)
  fail(`unsupported schema_version ${allowlist?.schema_version}.`);
for (const side of ["evm", "mavryk"]) {
  const section = allowlist[side];
  if (!section || typeof section.network !== "string")
    fail(`"${side}.network" is missing.`);
  if (!isNonEmptyStringArray(section.wrapped_bridges))
    fail(`"${side}.wrapped_bridges" is empty.`);
  if (!Array.isArray(section.tokens) || !section.tokens.length)
    fail(`"${side}.tokens" is empty.`);
}
if (!Number.isInteger(allowlist.evm.chain_id))
  fail(`"evm.chain_id" is missing.`);

// The admin host bumps `updated_at` on every publish; keep the file when
// nothing else changed so a sync only shows real contract changes.
const withoutTimestamp = (value) =>
  JSON.stringify({ ...value, updated_at: null });
const current = await readFile(target, "utf8")
  .then((text) => JSON.parse(text))
  .catch(() => null);
if (current && withoutTimestamp(current) === withoutTimestamp(allowlist)) {
  console.log("sync-bridge-allowlist: no changes.");
  process.exit(0);
}

const text = await prettier.format(JSON.stringify(allowlist), {
  ...(await prettier.resolveConfig(target)),
  filepath: target,
});
await writeFile(target, text);
console.log(
  `sync-bridge-allowlist: wrote ${target} (updated_at ${allowlist.updated_at ?? "unknown"}).`
);
