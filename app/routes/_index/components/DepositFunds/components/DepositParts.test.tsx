import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MaskedAddress } from "./DepositParts";

const render = (address: string) =>
  renderToString(<MaskedAddress address={address} />).replace(/<!-- -->/g, "");
const toText = (html: string) => html.replace(/<[^>]+>/g, "");

describe("MaskedAddress", () => {
  it.each([
    "0x1234f6a2c9b0d7e35a81c4e6f9b2d0a3e7c5abcd",
    "mv19MAVgCDwzuNMWprbHrUZhznoH8n9NWGWt",
    // Around the length where the ends nearly meet, e.g. NEAR names.
    "bob.near",
    "alices.near12",
    "alicesm.near12",
    "alicesmi.near12",
    "alicesmit.near12",
  ])("shows every character of %s exactly once", (address) => {
    expect(toText(render(address))).toBe(address);
  });

  it("lets a long address break in half", () => {
    const html = render("0x1234f6a2c9b0d7e35a81c4e6f9b2d0a3e7c5abcd");
    expect(toText(html.slice(0, html.indexOf("<wbr/>")))).toHaveLength(21);
  });
});
