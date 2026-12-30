import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import QRCode from "react-qr-code";
import { BaseError, UserRejectedRequestError } from "viem";
import { useChains, useConnect } from "wagmi";

import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";
import { RPopupHeader } from "~/lib/molecules/RPopupHeader";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";

import { WalletGlyph } from "./DepositParts";
import { getEvmWalletGroups, type EvmWalletOption } from "./evmWalletOptions";
import styles from "./IntentsConnectView.module.css";

type IntentsConnectViewProps = {
  ethereumWallet: Pick<EthereumContext, "isConnected" | "signOut">;
  onConnected: () => void;
  /** The X: back to the step this was opened from. */
  onClose: () => void;
  /** "Or Send From An External Wallet". */
  onSendExternal: () => void;
};

type Pane =
  | { kind: "intro" }
  /** Install links of the wallets that are not in this browser. */
  | { kind: "get" }
  | {
      kind: "wallet";
      wallet: EvmWalletOption;
      status: "opening" | "missing" | "error";
      error?: string;
      qrUri?: string;
    };

type QrProvider = {
  once?: (event: "display_uri", listener: (uri: string) => void) => void;
};

const isUserRejection = (error: unknown) =>
  error instanceof UserRejectedRequestError ||
  (error instanceof BaseError &&
    error.walk((cause) => cause instanceof UserRejectedRequestError) instanceof
      UserRejectedRequestError);

/** RainbowKit's logos load on demand, so the icon may arrive later. */
function WalletLogo({
  wallet,
  className,
}: {
  wallet: EvmWalletOption;
  className?: string;
}) {
  const { icon, iconBackground, name } = wallet;
  const [src, setSrc] = useState(typeof icon === "string" ? icon : undefined);
  useEffect(() => {
    if (typeof icon !== "function") {
      setSrc(icon);
      return;
    }
    let isCurrent = true;
    icon().then(
      (url) => {
        if (isCurrent) setSrc(url);
      },
      () => {
        // The lettered fallback stays.
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [icon]);
  return (
    <span
      aria-hidden="true"
      className={className ?? styles.logo}
      style={src && iconBackground ? { background: iconBackground } : undefined}
    >
      {src ? (
        <img alt="" src={src} />
      ) : (
        <RTokenIcon label={name} size="large" />
      )}
    </span>
  );
}

/**
 * "Connect A Wallet": the EVM wallets of RainbowKit's modal (same wagmi
 * connectors) in the design's two panes. A pick always asks the wallet
 * again, so "Change" can also choose another account. Phones keep
 * RainbowKit's own modal, which opens the wallet apps.
 */
export function IntentsConnectView({
  ethereumWallet,
  onConnected,
  onClose,
  onSendExternal,
}: IntentsConnectViewProps) {
  const { connectAsync, connectors } = useConnect();
  const chains = useChains();
  const [pane, setPane] = useState<Pane>({ kind: "intro" });
  const groups = useMemo(() => getEvmWalletGroups(connectors), [connectors]);
  const attemptRef = useRef(0);
  const isMountedRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleConnect = async (wallet: EvmWalletOption) => {
    const attempt = ++attemptRef.current;
    const isCurrent = () =>
      isMountedRef.current && attempt === attemptRef.current;
    setPane({
      kind: "wallet",
      wallet,
      status: wallet.isReady ? "opening" : "missing",
    });
    if (!wallet.isReady) return;
    const { connector, getQrUri } = wallet;
    try {
      if (ethereumWallet.isConnected) await ethereumWallet.signOut();
      if (getQrUri) {
        const provider = (await connector.getProvider()) as QrProvider;
        provider.once?.("display_uri", (uri) => {
          if (isCurrent())
            setPane((current) =>
              current.kind === "wallet"
                ? { ...current, qrUri: getQrUri(uri) }
                : current
            );
        });
      }
      // As RainbowKit does: stay on the wallet's network when it is one of
      // ours, else ask for the first one.
      const walletChainId = await connector.getChainId();
      const chainId =
        chains.find(({ id }) => id === walletChainId)?.id ?? chains[0]?.id;
      await connectAsync({ connector, chainId });
      if (isMountedRef.current) onConnected();
    } catch (error) {
      if (!isCurrent()) return;
      setPane({
        kind: "wallet",
        wallet,
        status: "error",
        error: isUserRejection(error)
          ? `You declined the connection in ${wallet.name}.`
          : `We couldn't connect to ${wallet.name}. Check the wallet, then try again.`,
      });
    }
  };

  const selectedId = pane.kind === "wallet" ? pane.wallet.id : null;
  const hasQr =
    pane.kind === "wallet" &&
    pane.status === "opening" &&
    Boolean(pane.wallet.getQrUri);

  const title =
    pane.kind === "intro"
      ? "Why Connect A Wallet?"
      : pane.kind === "get"
        ? "Get A Wallet"
        : hasQr
          ? "Scan With Your Phone"
          : "";
  let content: ReactNode;
  if (pane.kind === "intro")
    content = (
      <div className={styles.intro}>
        <ul className={styles.reasons}>
          <li>
            <span aria-hidden="true" className={styles.reasonIcon}>
              <WalletGlyph size={24} />
            </span>
            <span>
              <strong>See What You Can Deposit</strong>
              Equiteez reads the tokens in your wallet, so you can pick one and
              see your rate.
            </span>
          </li>
          <li>
            <span aria-hidden="true" className={styles.reasonIcon}>
              <RIcon data-icon="check" name="check-24" />
            </span>
            <span>
              <strong>Nothing Moves Without You</strong>
              Connecting sends nothing. You approve every deposit in your
              wallet.
            </span>
          </li>
        </ul>
        <div className={styles.introActions}>
          <RButton
            className={styles.action}
            onClick={() => setPane({ kind: "get" })}
            size="medium"
            tone="black"
            variant="secondary"
          >
            Get A Wallet
          </RButton>
          <button
            className={styles.textAction}
            onClick={onSendExternal}
            type="button"
          >
            Or Send From An External Wallet
          </button>
        </div>
      </div>
    );
  else if (pane.kind === "get")
    content = (
      <ul className={styles.getList}>
        {groups
          .flatMap((group) => group.wallets)
          .filter((wallet) => !wallet.isInstalled && wallet.downloadUrl)
          .map((wallet) => (
            <li key={wallet.id}>
              <WalletLogo wallet={wallet} />
              <span className={styles.walletName}>{wallet.name}</span>
              <RButton
                aria-label={`Get ${wallet.name}`}
                as="a"
                href={wallet.downloadUrl ?? ""}
                rel="noopener noreferrer"
                size="small"
                target="_blank"
                tone="black"
                variant="secondary"
              >
                Get
              </RButton>
            </li>
          ))}
      </ul>
    );
  else if (hasQr)
    content = (
      <div className={styles.scan}>
        <div className={styles.qr}>
          {pane.qrUri ? (
            <>
              <QRCode
                aria-label={`QR code to connect ${pane.wallet.name}`}
                level="M"
                role="img"
                size={264}
                value={pane.qrUri}
              />
              <WalletLogo className={styles.qrLogo} wallet={pane.wallet} />
            </>
          ) : (
            <span className={styles.qrLoading} role="status">
              <RIcon name="loading" size="medium" title="Loading the QR code" />
            </span>
          )}
        </div>
        <p className={styles.getRow}>
          Don&apos;t have a wallet app?
          <button
            className={styles.textAction}
            onClick={() => setPane({ kind: "get" })}
            type="button"
          >
            Get
          </button>
        </p>
      </div>
    );
  else {
    const { wallet, status, error } = pane;
    content = (
      <div className={styles.opening}>
        <span
          className={styles.openingLogo}
          data-active={status === "opening" || undefined}
        >
          {status === "opening" && (
            <svg aria-hidden="true" fill="none" viewBox="0 0 74 74">
              <rect height="71" rx="18.5" width="71" x="1.5" y="1.5" />
              <rect
                className={styles.openingDash}
                height="71"
                pathLength={100}
                rx="18.5"
                width="71"
                x="1.5"
                y="1.5"
              />
            </svg>
          )}
          <WalletLogo className={styles.largeLogo} wallet={wallet} />
        </span>
        <div className={styles.openingCopy} role="status">
          <RHeading
            as="h3"
            className={styles.openingTitle}
            data-heading=""
            size="h6"
            weight="medium"
          >
            {status === "opening"
              ? `Opening ${wallet.name}…`
              : status === "missing"
                ? `${wallet.name} Isn't Installed`
                : "Not Connected"}
          </RHeading>
          <p>
            {status === "opening"
              ? `Confirm the connection in ${wallet.name}. This only lets Equiteez see your balance.`
              : status === "missing"
                ? `Install ${wallet.name}, then reload this page to connect it.`
                : error}
          </p>
        </div>
        {status === "missing" ? (
          wallet.downloadUrl && (
            <RButton
              as="a"
              className={styles.retry}
              href={wallet.downloadUrl}
              rel="noopener noreferrer"
              size="medium"
              target="_blank"
              tone="black"
              variant="secondary"
            >
              Get {wallet.name}
            </RButton>
          )
        ) : (
          <RButton
            className={styles.retry}
            // Not returned: the button must stay enabled while it opens.
            onClick={() => void handleConnect(wallet)}
            size="medium"
            tone="black"
            variant="secondary"
          >
            Retry
          </RButton>
        )}
      </div>
    );
  }

  return (
    <div className={styles.view}>
      <section aria-label="Wallets" className={styles.wallets}>
        <RHeading
          as="h2"
          className={styles.title}
          data-heading=""
          size="h6"
          weight="medium"
        >
          Connect A Wallet
        </RHeading>
        <div className={styles.walletList}>
          {groups.map((group) => (
            <div className={styles.group} key={group.title}>
              <h3 className={styles.groupTitle}>{group.title}</h3>
              {group.wallets.map((wallet) => (
                <button
                  aria-pressed={wallet.id === selectedId}
                  className={styles.wallet}
                  key={wallet.id}
                  onClick={() => void handleConnect(wallet)}
                  type="button"
                >
                  <WalletLogo wallet={wallet} />
                  <span className={styles.walletName}>{wallet.name}</span>
                  {wallet.isInstalled && (
                    <span className={styles.detected}>Detected</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
      </section>
      <section aria-label={title || "Wallet"} className={styles.pane}>
        <RPopupHeader
          onBack={
            pane.kind === "get" ? () => setPane({ kind: "intro" }) : undefined
          }
          onClose={onClose}
          // The non-breaking space keeps the bar's height without a title.
          title={
            title || (
              <>
                <span className="sr-only">Connecting</span>&nbsp;
              </>
            )
          }
        />
        {content}
      </section>
    </div>
  );
}
