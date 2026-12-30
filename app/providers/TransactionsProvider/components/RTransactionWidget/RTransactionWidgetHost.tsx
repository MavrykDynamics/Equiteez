import { createRef, useEffect, useRef, type RefObject } from "react";
import { BigNumber } from "bignumber.js";
import { CSSTransition, TransitionGroup } from "react-transition-group";
import { useTransactionWidget } from "../../TransactionWidgetProvider";
import type { TransactionWidgetModel } from "../../transactionWidget.helpers";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { USDT_BRIDGE } from "~/consts/usdtBridge";
import { getIntentTokenIcon } from "~/lib/intents/intentAssetIcon";

import { getWidgetStageLabel } from "./depositStages";
import { RTransactionWidget } from "./RTransactionWidget";
import styles from "./RTransactionWidgetHost.module.css";

/** What arrives: the direct bridge mints wUSDT for the USDT it locked, 1:1. */
const getReceivedSymbol = ({ kind, symbol }: TransactionWidgetModel) =>
  kind !== "intent" && symbol === USDT_BRIDGE.sourceToken.symbol
    ? USDT_BRIDGE.destinationToken.symbol
    : symbol;

/** "4,999.946": every decimal stays. */
const formatWidgetAmount = ({ amount }: TransactionWidgetModel) =>
  amount === null ? null : new BigNumber(amount).toFormat();

/** Presentation only; received deposit events own widget progress. */
export function RTransactionWidgetHost() {
  const { visibleModels, isOpen, dismiss } = useTransactionWidget();
  const panel = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const shouldFollow = useRef(true);
  const itemRefs = useRef(new Map<string, RefObject<HTMLDivElement>>());
  const animationTimers = useRef(
    new Map<string, ReturnType<typeof setTimeout>>()
  );
  useEffect(() => {
    const timers = animationTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);
  const getItemRef = (id: string) => {
    let ref = itemRefs.current.get(id);
    if (!ref) {
      ref = createRef<HTMLDivElement>();
      itemRefs.current.set(id, ref);
    }
    return ref;
  };
  useEffect(() => {
    const scrollToBottom = () => {
      if (shouldFollow.current && panel.current)
        panel.current.scrollTop = panel.current.scrollHeight;
    };
    scrollToBottom();
    if (!content.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(scrollToBottom);
    observer.observe(content.current);
    if (panel.current) observer.observe(panel.current);
    return () => observer.disconnect();
  }, [isOpen, visibleModels]);
  if (!isOpen) return null;
  return (
    <section
      ref={panel}
      aria-label="Bridge deposits"
      className={styles.panel}
      onScroll={(event) => {
        const target = event.currentTarget;
        shouldFollow.current =
          target.scrollHeight - target.scrollTop - target.clientHeight <= 2;
      }}
    >
      <div ref={content}>
        <TransitionGroup component={null}>
          {visibleModels.map((model) => {
            const id =
              model.presentationId ?? model.backendId ?? model.operationId;
            const ref = getItemRef(id);
            // Bridge cards get a logo only for a known token, never a letter.
            const symbol = getReceivedSymbol(model);
            const tokenIconSrc = model.tokenIcon ?? getIntentTokenIcon(symbol);
            return (
              <CSSTransition
                key={id}
                nodeRef={ref}
                addEndListener={(done: () => void) => {
                  clearTimeout(animationTimers.current.get(id));
                  animationTimers.current.set(
                    id,
                    setTimeout(() => {
                      animationTimers.current.delete(id);
                      done();
                    }, 360)
                  );
                }}
                classNames={{
                  enter: styles.collapsed,
                  enterActive: styles.expanded,
                  exitActive: styles.collapsed,
                }}
                onExited={() => itemRefs.current.delete(id)}
              >
                <div ref={ref} className={styles.item}>
                  <div className={styles.clip}>
                    <div className={styles.spacing}>
                      <RTransactionWidget
                        className={styles.widget}
                        amount={formatWidgetAmount(model)}
                        amountMode="token"
                        isAmountEstimate={model.isAmountEstimate}
                        symbol={symbol}
                        tokenIcon={
                          model.kind === "intent" || tokenIconSrc ? (
                            <RTokenIcon
                              label={symbol}
                              size="small"
                              src={tokenIconSrc}
                            />
                          ) : undefined
                        }
                        sourceExplorerUrl={model.sourceExplorerUrl}
                        state={model.state}
                        stageLabel={getWidgetStageLabel(model)}
                        steps={model.steps}
                        label={
                          model.kind === "intent"
                            ? "Cross-chain deposit"
                            : undefined
                        }
                        onDismiss={
                          model.isTerminal
                            ? () =>
                                dismiss(model.backendId ?? model.operationId)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </div>
              </CSSTransition>
            );
          })}
        </TransitionGroup>
      </div>
    </section>
  );
}
