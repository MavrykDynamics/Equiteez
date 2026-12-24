import { appendFileSync } from "node:fs";
import type { ZodIssue, ZodTypeAny } from "zod";
import { z } from "zod";

// Public test hosts from wrangler.toml [env.preview.vars]; CI and local runs
// can point the suite elsewhere through the same variable names the app uses.
export const RWA_API = trimSlash(
  process.env.RWA_API?.trim() || "https://test-api.rwa.equiteez.com/api/v1"
);
export const RWA_SERVICES_API = trimSlash(
  process.env.RWA_SERVICES_API?.trim() ||
    "https://services.api.mavryk.network/v1/rwa"
);

const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [1_000, 3_000];

function trimSlash(url: string) {
  return url.replace(/\/+$/, "");
}

/**
 * `unavailable`: the service could not be reached or answered 5xx/429 after
 * retries. Not a contract failure: an outage must not fail the gate.
 * `response`: the service answered; status and body are the contract's
 * business (a 404 means an endpoint we use is gone).
 */
export type FetchResult =
  | { kind: "response"; status: number; body: unknown; isJson: boolean }
  | { kind: "unavailable"; reason: string };

const isRetryableStatus = (status: number) => status === 429 || status >= 500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Hosts that could not be reached at all: later calls skip at once instead of
// spending a full retry cycle per asset.
const unreachableOrigins = new Map<string, string>();

export async function fetchJson(url: string): Promise<FetchResult> {
  const { origin } = new URL(url);
  const knownOutage = unreachableOrigins.get(origin);
  if (knownOutage) return { kind: "unavailable", reason: knownOutage };

  let lastReason = "";
  let isNetworkFailure = false;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await wait(RETRY_DELAYS_MS[attempt - 1]);

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      lastReason = error instanceof Error ? error.message : String(error);
      isNetworkFailure = true;
      continue;
    }

    if (isRetryableStatus(response.status)) {
      lastReason = `HTTP ${response.status}`;
      isNetworkFailure = false;
      continue;
    }

    const text = await response.text();
    try {
      return {
        kind: "response",
        status: response.status,
        body: JSON.parse(text),
        isJson: true,
      };
    } catch {
      return {
        kind: "response",
        status: response.status,
        body: text.slice(0, 200),
        isJson: false,
      };
    }
  }

  if (isNetworkFailure) unreachableOrigins.set(origin, lastReason);

  return { kind: "unavailable", reason: lastReason };
}

const formatPath = (path: (string | number)[]) =>
  path.length
    ? path
        .map((part) => (typeof part === "number" ? `[${part}]` : `.${part}`))
        .join("")
        .replace(/^\./, "")
    : "(root)";

const formatIssue = (issue: ZodIssue) =>
  `  - ${formatPath(issue.path)}: ${issue.message} (${issue.code})`;

const MAX_LISTED_ISSUES = 20;

/** Parses `body` with the app's schema; returns a readable failure or null. */
export function describeSchemaMismatch(
  schema: ZodTypeAny,
  body: unknown
): string | null {
  const result = schema.safeParse(body);
  if (result.success) return null;

  const { issues } = result.error;
  const listed = issues.slice(0, MAX_LISTED_ISSUES).map(formatIssue);
  if (issues.length > MAX_LISTED_ISSUES) {
    listed.push(`  … and ${issues.length - MAX_LISTED_ISSUES} more`);
  }

  return listed.join("\n");
}

/**
 * Checks one endpoint response. Returns a failure line, or null when the
 * response is a 200 JSON body that the schema accepts.
 */
export function checkResponse(
  label: string,
  result: Extract<FetchResult, { kind: "response" }>,
  schema: ZodTypeAny
): string | null {
  if (result.status !== 200) return `${label}: HTTP ${result.status}`;
  if (!result.isJson) return `${label}: the response is not JSON`;

  recordUnknownKeys(label, schema, result.body);
  const mismatch = describeSchemaMismatch(schema, result.body);

  return mismatch ? `${label}: the app's schema rejects it\n${mismatch}` : null;
}

// ---------------------------------------------------------------------------
// Fields the backend sends that our schemas do not declare. Zod drops them
// silently, so they are reported (not failed): new fields are not breaking,
// but they are often the first sign of a reshaped response.

const unwrap = (schema: ZodTypeAny): ZodTypeAny => {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodCatch ||
    schema instanceof z.ZodReadonly ||
    schema instanceof z.ZodBranded
  ) {
    return unwrap(
      schema instanceof z.ZodBranded ? schema.unwrap() : schema._def.innerType
    );
  }
  if (schema instanceof z.ZodEffects) return unwrap(schema.innerType());
  if (schema instanceof z.ZodPipeline) return unwrap(schema._def.in);
  if (schema instanceof z.ZodLazy) return unwrap(schema.schema);

  return schema;
};

export function findUnknownKeys(
  schema: ZodTypeAny,
  value: unknown,
  path = ""
): string[] {
  const inner = unwrap(schema);

  if (inner instanceof z.ZodObject) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const shape = inner.shape as Record<string, ZodTypeAny>;
    const isPassthrough = inner._def.unknownKeys === "passthrough";

    return Object.entries(value).flatMap(([key, child]) => {
      const childPath = path ? `${path}.${key}` : key;
      if (key in shape) return findUnknownKeys(shape[key], child, childPath);

      return isPassthrough ? [] : [childPath];
    });
  }

  if (inner instanceof z.ZodArray && Array.isArray(value)) {
    return value.flatMap((item) =>
      findUnknownKeys(inner.element, item, `${path}[]`)
    );
  }

  if (inner instanceof z.ZodRecord && value && typeof value === "object") {
    return Object.values(value).flatMap((child) =>
      findUnknownKeys(inner.valueSchema, child, `${path}{}`)
    );
  }

  if (inner instanceof z.ZodUnion || inner instanceof z.ZodDiscriminatedUnion) {
    const options = (inner.options as ZodTypeAny[]).filter(
      (option) => option.safeParse(value).success
    );

    return options.length ? findUnknownKeys(options[0], value, path) : [];
  }

  return [];
}

const unknownKeysByEndpoint = new Map<string, Set<string>>();
const skippedChecks: string[] = [];

function recordUnknownKeys(label: string, schema: ZodTypeAny, body: unknown) {
  const keys = findUnknownKeys(schema, body);
  if (!keys.length) return;

  // Labels end in " [SYMBOL]" for per-asset calls; group per endpoint so ten
  // assets do not repeat one field.
  const endpoint = label.replace(/\s\[[^\]]*\]$/, "");
  const known = unknownKeysByEndpoint.get(endpoint) ?? new Set<string>();
  keys.forEach((key) => known.add(key));
  unknownKeysByEndpoint.set(endpoint, known);
}

/** A check that could not run: reported as a warning, never a failure. */
export function recordSkipped(label: string, reason: string) {
  skippedChecks.push(`${label}: ${reason}`);
  if (process.env.GITHUB_ACTIONS) {
    console.log(
      `::warning title=API contract check skipped::${label}: ${reason}`
    );
  } else {
    console.warn(`API contract check skipped: ${label}: ${reason}`);
  }
}

/** Writes unknown fields and outages to the job summary (or the console). */
export function writeReport() {
  const lines: string[] = [];

  if (skippedChecks.length) {
    lines.push("### Skipped checks", "");
    skippedChecks.forEach((line) => lines.push(`- ${line}`));
    lines.push("");
  }

  if (unknownKeysByEndpoint.size) {
    lines.push(
      "### Fields the backend sends that our schemas do not declare",
      "",
      "Not a failure: Zod drops them. Review whether the UI should use them.",
      ""
    );
    unknownKeysByEndpoint.forEach((keys, endpoint) => {
      lines.push(
        `- \`${endpoint}\`: ${[...keys].map((k) => `\`${k}\``).join(", ")}`
      );
    });
    lines.push("");
  }

  if (!lines.length) return;

  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    appendFileSync(summaryFile, ["## API contract", "", ...lines].join("\n"));
  } else {
    console.info(lines.join("\n"));
  }
}
