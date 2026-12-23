import { describe, expect, it } from "vitest";

import { intentIssueCodes } from "~/lib/apis/intents/intents.schema";
import type { IntentIssue } from "~/lib/apis/intents";
import { getIntentIssueCopy, isIntentIssueReview } from "./intentIssue";

const issue = (
  code: IntentIssue["code"],
  userAction: IntentIssue["userAction"]
): IntentIssue => ({ stage: "SWAP", code, userAction, since: null });

describe("intent issue copy", () => {
  it.each(intentIssueCodes)("has copy for %s", (code) => {
    const copy = getIntentIssueCopy(issue(code, "WAIT"));
    expect(copy.title).not.toBe("");
    expect(copy.description).not.toBe("");
    expect(copy.shouldShowOperationId).toBe(false);
  });

  it("falls back on the user action for an unknown code, with the operation ID", () => {
    expect(getIntentIssueCopy(issue("UNKNOWN", "NEW_TRANSFER"))).toMatchObject({
      title: "Start a new deposit",
      tone: "warning",
      shouldShowOperationId: true,
    });
    expect(getIntentIssueCopy(issue("UNKNOWN", "UNKNOWN"))).toMatchObject({
      description: "Check the transfer status.",
      tone: "info",
    });
  });

  it("asks for support only, never for a second payment", () => {
    // The codes whose `userAction` is CONTACT_SUPPORT (§6.7).
    for (const code of [
      "QUOTE_UNDER_REVIEW",
      "PROVIDER_FAILED",
      "PROVIDER_REPORT_REJECTED",
      "SWAP_UNDER_REVIEW",
      "DELIVERY_UNDER_REVIEW",
      "CUSTODY_UNDER_REVIEW",
      "FORWARDING_UNDER_REVIEW",
      "MINT_UNDER_REVIEW",
    ] as const) {
      const copy = getIntentIssueCopy(issue(code, "CONTACT_SUPPORT"));
      expect(copy).toMatchObject({
        tone: "error",
        shouldShowOperationId: true,
      });
      expect(copy.description).toMatch(/Do not send another deposit/);
    }
    expect(isIntentIssueReview(issue("MINT_DELAYED", "WAIT"))).toBe(false);
    expect(isIntentIssueReview(null)).toBe(false);
  });
});
