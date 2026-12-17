// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const offered = {
  method: "gasless" as "gasless" | "mvrk" | null,
  isGaslessOffered: true,
  canChoose: true,
  isLoading: false,
  isSaving: false,
  hasLoadError: false,
  error: null as string | null,
};
const mocks = vi.hoisted(() => ({
  payment: {} as Record<string, unknown>,
  save: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("~/providers/GasPaymentProvider/GasPaymentProvider", () => ({
  useGasPayment: () => ({
    ...mocks.payment,
    save: mocks.save,
    reload: mocks.reload,
  }),
}));

import { GasPayment } from "./GasPayment";

let container: HTMLDivElement;
let root: Root;

const render = (payment: Partial<typeof offered> = {}) => {
  mocks.payment = { ...offered, ...payment };
  return act(async () => root.render(<GasPayment />));
};
const text = () => container.textContent ?? "";
const radio = (value: string) =>
  container.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.save.mockReset().mockResolvedValue(true);
  mocks.reload.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("GasPayment", () => {
  it("shows the saved method and what it means", async () => {
    await render();

    expect(radio("gasless").checked).toBe(true);
    expect(radio("mvrk").checked).toBe(false);
    expect(text()).toContain("without MVRK");
    expect(text()).toContain(
      "Withdrawals and primary purchases always use MVRK."
    );
  });

  it("saves the other method at once and shows it while saving", async () => {
    let finish!: (saved: boolean) => void;
    mocks.save.mockReturnValue(
      new Promise<boolean>((resolve) => (finish = resolve))
    );
    await render();

    await act(async () => radio("mvrk").click());
    expect(mocks.save).toHaveBeenCalledWith("mvrk");
    expect(radio("mvrk").checked).toBe(true);

    // Refused: back to what is saved
    await act(async () => finish(false));
    expect(radio("gasless").checked).toBe(true);
  });

  it("cannot be changed while a save is running", async () => {
    await render({ isSaving: true });

    expect(radio("gasless").disabled).toBe(true);
    expect(radio("mvrk").disabled).toBe(true);
  });

  it("keeps the choice next to a failed save", async () => {
    await render({ error: "Payment settings are temporarily unavailable." });

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "temporarily unavailable"
    );
    expect(radio("gasless")).toBeTruthy();
    expect(container.querySelector("button")).toBeNull();
  });

  it("offers a retry instead of a guess when the choice did not load", async () => {
    await render({
      method: null,
      canChoose: false,
      hasLoadError: true,
      error: "Payment settings could not be loaded.",
    });

    expect(container.querySelector("input")).toBeNull();
    await act(async () => container.querySelector("button")!.click());
    expect(mocks.reload).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "only MVRK is offered",
      { method: "mvrk" as const, isGaslessOffered: false, canChoose: false },
    ],
    ["only Gas Credits are offered", { canChoose: false }],
  ])("is hidden when %s", async (_name, payment) => {
    await render(payment);

    expect(container.innerHTML).toBe("");
  });
});
