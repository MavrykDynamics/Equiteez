import { useMemo, type MouseEvent } from "react";
import clsx from "clsx";

import { RIcon, type RIconSize } from "~/lib/atoms/RIcon";
import { RText, type RTextProps } from "~/lib/atoms/RTypography/RText";
import { NEXUS_LINK } from "~/consts";
import useCopyToClipboard from "~/lib/ui/useCopyToClipboard";
import useTippy from "~/lib/ui/useTippy";

import styles from "./OperationHash.module.css";

type OperationHashProps = {
  className?: string;
  /** The copy tooltip: "Copy address" when the hash is an address */
  copyLabel?: string;
  /**
   * "medium" draws Figma's 12px copy glyph (Wallet → Signing key, the wallet
   * panel's asset sheet) in the same 16px slot, so the row keeps its size
   */
  copyIconSize?: RIconSize;
  /** "wrap": the whole hash, over as many lines as the box needs */
  display?: "full" | "short" | "wrap";
  /** Black copy and Nexus icons (the wallet panel's portfolio card) in
   *  place of the grey ones that turn black on hover */
  hasBlackIcons?: boolean;
  /** The hash's text size: body S on the wallet panel's portfolio card */
  textSize?: RTextProps["size"];
  operationHash: string;
  /** False for values Nexus has no page for, such as a public key */
  withNexusLink?: boolean;
};

function getShortHash(hash: string) {
  return `${hash.slice(0, 7)}...${hash.slice(-3)}`;
}

function getNexusEntityPath(operationHash: string) {
  if (operationHash.startsWith("KT")) {
    return "contract";
  }

  if (operationHash.startsWith("mv")) {
    return "account";
  }

  return "operation";
}

export function OperationHash({
  className,
  copyLabel = "Copy hash",
  copyIconSize = "small",
  display = "short",
  hasBlackIcons = false,
  operationHash,
  textSize = "body-sm",
  withNexusLink = true,
}: OperationHashProps) {
  const nexusEntityPath = getNexusEntityPath(operationHash);
  // "Copied!" for 2 seconds after a copy, then the label again
  const { copied, setCopied } = useCopyToClipboard();
  const copyTooltipRef = useTippy<HTMLButtonElement>(
    useMemo(
      () => ({
        animation: "shift-away-subtle",
        content: copied ? "Copied!" : copyLabel,
        hideOnClick: false,
        placement: "top" as const,
        theme: "operation-hash",
        trigger: "mouseenter focus",
      }),
      [copied, copyLabel]
    )
  );
  const nexusTooltipRef = useTippy<HTMLAnchorElement>(
    useMemo(
      () => ({
        animation: "shift-away-subtle",
        content: "Open on Nexus",
        hideOnClick: false,
        placement: "top" as const,
        theme: "operation-hash",
        trigger: "mouseenter focus",
      }),
      []
    )
  );

  const handleCopy = async () => {
    if (!navigator.clipboard) {
      console.error("OperationHash: the clipboard is not available");
      return;
    }

    try {
      await navigator.clipboard.writeText(operationHash);
      setCopied(true);
    } catch (error) {
      // Leave the label as it is: nothing was copied
      console.error("OperationHash: copy failed", error);
    }
  };

  const handleActionClick = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  return (
    <span
      className={clsx(
        styles.operationHash,
        styles[display],
        hasBlackIcons && styles.blackIcons,
        className
      )}
    >
      {/* A button, so the copy also works from the keyboard */}
      <button
        aria-label={copyLabel}
        className={styles.operationHashText}
        ref={copyTooltipRef}
        onClick={(event) => {
          handleActionClick(event);
          void handleCopy();
        }}
        type="button"
      >
        <RText className={styles.hashText} size={textSize}>
          {display === "short" ? getShortHash(operationHash) : operationHash}
        </RText>
        <span className={styles.action}>
          {/* "medium": Figma's 12px copy glyph (copy-16) in the same slot */}
          <RIcon
            name={copyIconSize === "medium" ? "copy-16" : "copy"}
            size="small"
          />
        </span>
      </button>

      {withNexusLink && (
        <a
          aria-label={
            nexusEntityPath === "operation"
              ? "View transaction in Nexus"
              : "View in Nexus"
          }
          className={styles.actionLink}
          href={`${NEXUS_LINK}/explorer/${nexusEntityPath}/${operationHash}`}
          onClick={handleActionClick}
          ref={nexusTooltipRef}
          rel="noreferrer"
          target="_blank"
        >
          <RIcon name="arrow-long-up-right" size="small" />
        </a>
      )}
    </span>
  );
}
