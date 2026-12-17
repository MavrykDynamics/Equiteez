import { RSkeletonReveal } from "~/lib/atoms/RSkeleton";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useDebounce } from "use-debounce";

import { fetchWalletTransactionHistory } from "~/lib/apis/rwa/orders/orders";
import { useFreshQuery } from "~/lib/apis/rwa/freshness";
import { Spinner } from "~/lib/atoms/Spinner";
import { RPagination, RPaginationSummary } from "~/lib/molecules/RPagination";
import {
  getNextSortState,
  TableHeader,
  type SortState,
} from "~/lib/molecules/RSortableTableHeader";
import { RText } from "~/lib/atoms/RTypography/RText";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";
import { useUserContext } from "~/providers/UserProvider/user.provider";

import { GasCreditTopUpTableRow } from "./GasCreditTopUpTableRow";
import { TransactionHistoryTableRow } from "./TransactionHistoryTableRow";
import {
  headers,
  SEARCH_START_LENGTH,
  type ServerSortKey,
  type TransactionHistoryTabProps,
} from "./TransactionHistoryTab.types";
import styles from "./styles.module.css";
import {
  ActivityTableSkeleton,
  type ActivitySkeletonCell,
} from "~/routes/portfolio.activity/components/ActivityTableSkeleton";

// One entry per column of the tab's grid template
const SKELETON_COLUMNS: ActivitySkeletonCell[] = [
  "date",
  "asset",
  "text",
  "text",
  "text",
  "text",
  "badge",
];

const TRANSACTION_HISTORY_PER_PAGE = 10;

export function TransactionHistoryTab({
  searchValue,
}: TransactionHistoryTabProps) {
  const { userAddress } = useUserContext();
  const { isGaslessOffered: withTopUps } = useGasPayment();
  const [sort, setSort] = useState<SortState<ServerSortKey>>({
    direction: "descending",
    key: "date",
  });
  const [page, setPage] = useState(1);

  const normalizedSearch = useMemo(() => {
    const term = searchValue.trim().toLowerCase();

    if (term.length < SEARCH_START_LENGTH) return "";

    return term;
  }, [searchValue]);

  const [searchValueDebounced] = useDebounce(normalizedSearch, 300);

  useEffect(() => {
    setPage(1);
  }, [searchValueDebounced]);

  const serverSort = useMemo(() => {
    if (!sort) {
      return "";
    }

    const direction = sort.direction === "descending" ? "desc" : "asc";

    return `${sort.key}_${direction}`;
  }, [sort]);

  const transactionHistoryQuery = useFreshQuery({
    queryKey: [
      "fetchWalletOrderHistory",
      "transactions",
      userAddress,
      withTopUps,
      searchValueDebounced,
      serverSort,
      page,
    ],
    queryFn: () =>
      fetchWalletTransactionHistory({
        page,
        perPage: TRANSACTION_HISTORY_PER_PAGE,
        search: searchValueDebounced || undefined,
        sort: serverSort || undefined,
        walletAddress: userAddress ?? "",
        withTopUps,
      }),
    enabled: Boolean(userAddress),
    placeholderData: (previousData) => previousData,
    retry: false,
  });

  useEffect(() => {
    const totalPages = transactionHistoryQuery.data?.total_pages ?? 0;

    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [page, transactionHistoryQuery.data?.total_pages]);

  const isInitialLoading =
    transactionHistoryQuery.isLoading && !transactionHistoryQuery.data;
  const skeleton = (
    <ActivityTableSkeleton
      ariaLabel="Loading transaction history"
      columns={SKELETON_COLUMNS}
      styles={styles}
    />
  );
  // Every branch returns this same RSkeletonReveal at the root, so it stays
  // mounted and crossfades the skeleton into whatever state loads
  const reveal = (content: ReactNode) => (
    <RSkeletonReveal isLoading={isInitialLoading} skeleton={skeleton}>
      {content}
    </RSkeletonReveal>
  );

  if (isInitialLoading) {
    return reveal(null);
  }

  if (transactionHistoryQuery.isError) {
    return reveal(
      <div className={styles.state} aria-live="polite">
        <RText color="neutral-600" size="body-sm">
          Unable to load transaction history.
        </RText>
      </div>
    );
  }

  const transactions = transactionHistoryQuery.data?.items ?? [];

  if (!transactions.length) {
    return reveal(
      <div className={styles.state}>
        <RText color="neutral-600" size="body-sm">
          No transaction history.
        </RText>
      </div>
    );
  }

  const handleSort = (key: ServerSortKey) => {
    setSort((currentSort) => getNextSortState(currentSort, key));
    setPage(1);
  };

  const { total, total_pages: totalPages = 0 } =
    transactionHistoryQuery.data ?? {};

  return reveal(
    <div className={styles.content}>
      <div className={styles.viewport}>
        {transactionHistoryQuery.isPlaceholderData && (
          <div
            className={styles.loadingOverlay}
            role="status"
            aria-live="polite"
          >
            <Spinner size={32} />
          </div>
        )}
        <div className={styles.table} role="table">
          <div className={styles.headerRow} role="row">
            {headers.map((header, index) => (
              <div
                className={styles.headerCell}
                key={`${header.label}-${index}`}
                role="columnheader"
              >
                <TableHeader
                  direction={
                    sort?.key === header.sortKey ? sort?.direction : undefined
                  }
                  label={header.label}
                  onSort={
                    header.sortKey
                      ? () => handleSort(header.sortKey ?? "date")
                      : undefined
                  }
                />
              </div>
            ))}
          </div>

          <div role="rowgroup">
            {transactions.map((transaction) =>
              "gas_credit_top_up" in transaction ? (
                <GasCreditTopUpTableRow
                  key={transaction.id}
                  transaction={transaction}
                />
              ) : (
                <TransactionHistoryTableRow
                  key={transaction.id}
                  transaction={transaction}
                />
              )
            )}
          </div>
        </div>
      </div>
      {total && totalPages > 0 ? (
        <div className={styles.paginationFooter}>
          <RPaginationSummary
            currentPage={page}
            noun="transactions"
            pageItemCount={transactionHistoryQuery.data?.items.length ?? 0}
            pageSize={transactionHistoryQuery.data?.per_page ?? 0}
            totalItems={total}
          />
          <RPagination
            ariaLabel="Transaction history pagination"
            currentPage={page}
            isLoading={transactionHistoryQuery.isFetching}
            onPageChange={setPage}
            totalPages={totalPages}
          />
        </div>
      ) : null}
    </div>
  );
}
