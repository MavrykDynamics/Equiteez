// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useReviewRepricing } from "./useReviewRepricing";

type Deposit = Parameters<typeof useReviewRepricing>[0];

const oldReview = { phase: "review", key: "old" } as Deposit["review"];
const newReview = { phase: "review", key: "new" } as Deposit["review"];
const form = { phase: "form" } as Deposit["review"];

let root: Root;
let result: ReturnType<typeof useReviewRepricing>;
let deposit: Deposit;

function Probe({ value }: { value: Deposit }) {
  result = useReviewRepricing(value);
  return null;
}
const render = async (changes: Partial<Deposit> = {}) => {
  deposit = { ...deposit, ...changes };
  await act(async () => root.render(<Probe value={deposit} />));
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
  deposit = {
    review: oldReview,
    canReview: true,
    previewStatus: "ready",
    slippageBps: 100,
    cancelReview: vi.fn(),
    setSlippageBps: vi.fn(),
    startReview: vi.fn(() => Promise.resolve()),
  } as unknown as Deposit;
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

/** The controller after a change: back on the form, pricing the new limit. */
const loading = {
  review: form,
  canReview: false,
  previewStatus: "loading",
  slippageBps: 50,
} as const;

it("keeps the old review on screen until the new one is ready", async () => {
  await render();
  await act(async () => result.changeSlippage(50));
  expect(deposit.cancelReview).toHaveBeenCalledTimes(1);
  expect(deposit.setSlippageBps).toHaveBeenCalledWith(50);
  await render(loading);
  expect(result.frozenReview).toBe(oldReview);
  expect(deposit.startReview).not.toHaveBeenCalled();

  let finish = () => {};
  const startReview = vi.fn(
    () => new Promise<void>((resolve) => (finish = resolve))
  );
  await render({ canReview: true, previewStatus: "ready", startReview });
  expect(startReview).toHaveBeenCalledTimes(1);
  expect(result.frozenReview).toBe(oldReview);
  await render({ review: newReview });
  expect(result.frozenReview).toBeNull();
  await act(async () => finish());
  expect(startReview).toHaveBeenCalledTimes(1);
});

it("returns to the form, which explains it, when the new price fails", async () => {
  await render();
  await act(async () => result.changeSlippage(50));
  await render(loading);
  await render({ previewStatus: "error" });
  expect(result.frozenReview).toBeNull();
  expect(deposit.startReview).not.toHaveBeenCalled();
});

it("does nothing for the same limit or outside the review", async () => {
  await render();
  await act(async () => result.changeSlippage(100));
  await render({ review: { phase: "operation" } as Deposit["review"] });
  await act(async () => result.changeSlippage(50));
  expect(deposit.cancelReview).not.toHaveBeenCalled();
  expect(deposit.setSlippageBps).not.toHaveBeenCalled();
  expect(result.frozenReview).toBeNull();
});

it("drops the old review when the user goes back", async () => {
  await render();
  await act(async () => result.changeSlippage(50));
  await render(loading);
  await act(async () => result.cancelRepricing());
  expect(result.frozenReview).toBeNull();
  await render({ canReview: true, previewStatus: "ready" });
  expect(deposit.startReview).not.toHaveBeenCalled();
});
