import { RSkeletonReveal } from "~/lib/atoms/RSkeleton";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useDebounce } from "use-debounce";

import { fetchWalletOpenOrders } from "~/lib/apis/rwa/orders/orders";
import { useFreshQuery } from "~/lib/apis/rwa/freshness";
import { Spinner } from "~/lib/atoms/Spinner";
import { RPagination, RPaginationSummary } from "~/lib/molecules/RPagination";
import {
  getNextSortState,
  TableHeader,
  type SortState,
} from "~/lib/molecules/RSortableTableHeader";
import { useUserContext } from "~/providers/UserProvider/user.provider";

import { OpenOrdersTableRow } from "./OpenOrdersTableRow";
import {
  headers,
  SEARCH_START_LENGTH,
  type OpenOrdersTabProps,
  type ServerSortKey,
} from "./OpenOrdersTab.types";
import styles from "./styles.module.css";
import {
  ActivityTableSkeleton,
  type ActivitySkeletonCell,
} from "~/routes/portfolio.activity/components/ActivityTableSkeleton";

// One entry per column of the tab's grid template
const SKELETON_COLUMNS: ActivitySkeletonCell[] = [
  "date",
  "text",
  "text",
  "text",
  "text",
  "progress",
  "text",
  "text",
  "icon",
];
import { RText } from "~/lib/atoms/RTypography/RText";
import { useAuthContext } from "~/providers/AuthProvider/auth.provider";
import { OpenOrdersConnectWalletState } from "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OpenOrdersConnectWalletState";

const OPEN_ORDERS_PER_PAGE = 10;

export function OpenOrdersTab({
  searchValue = "",
  tokenAddress,
}: OpenOrdersTabProps) {
  const { userAddress } = useUserContext();
  const { isAuthenticated } = useAuthContext();
  const canFetchOrders = isAuthenticated && Boolean(userAddress);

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

  const openOrdersQuery = useFreshQuery({
    queryKey: [
      "fetchWalletOpenOrders",
      userAddress ?? "",
      searchValueDebounced,
      serverSort,
      page,
      tokenAddress,
    ],
    queryFn: () =>
      fetchWalletOpenOrders({
        page,
        perPage: OPEN_ORDERS_PER_PAGE,
        search: searchValueDebounced || undefined,
        sort: serverSort || undefined,
        tokenAddress,
        walletAddress: userAddress ?? "",
      }),
    enabled: Boolean(userAddress),
    placeholderData: (previousData) => previousData,
    retry: false,
  });

  useEffect(() => {
    const totalPages = openOrdersQuery.data?.total_pages ?? 0;

    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [openOrdersQuery.data?.total_pages, page]);

  const isInitialLoading = openOrdersQuery.isLoading && !openOrdersQuery.data;
  const skeleton = (
    <ActivityTableSkeleton
      ariaLabel="Loading open orders"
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

  if (!canFetchOrders) {
    return reveal(
      <OpenOrdersConnectWalletState
        title="No Open Orders"
        description="Connect your wallet to view your open orders."
      />
    );
  }

  if (openOrdersQuery.isError) {
    return reveal(
      <div className={styles.state} aria-live="polite">
        <RText color="neutral-600" size="body-sm">
          Unable to load open orders.
        </RText>
      </div>
    );
  }

  const orders = openOrdersQuery.data?.items ?? [];

  if (!orders.length) {
    return reveal(
      <div className={styles.state}>
        <RText color="neutral-600" size="body-sm">
          No open orders.
        </RText>
      </div>
    );
  }

  const handleSort = (key: ServerSortKey) => {
    setSort((currentSort) => getNextSortState(currentSort, key));
    setPage(1);
  };

  const { total, total_pages: totalPages = 0 } = openOrdersQuery.data ?? {};

  return reveal(
    <div className={styles.content}>
      <div className={styles.viewport}>
        {openOrdersQuery.isPlaceholderData && (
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
                key={`${header.label}-${index}`}
                className={styles.headerCell}
                role="columnheader"
              >
                <TableHeader
                  direction={
                    sort?.key === header.sortKey ? sort?.direction : undefined
                  }
                  label={header.label}
                  onSort={
                    header.sortKey
                      ? () => handleSort(header.sortKey ?? "amount")
                      : undefined
                  }
                />
              </div>
            ))}
          </div>

          <div role="rowgroup">
            {orders.map((order) => (
              <OpenOrdersTableRow key={order.id} order={order} />
            ))}
          </div>
        </div>
      </div>
      {total && totalPages > 0 ? (
        <div className={styles.paginationFooter}>
          <RPaginationSummary
            currentPage={page}
            noun="orders"
            pageItemCount={openOrdersQuery.data?.items.length ?? 0}
            pageSize={openOrdersQuery.data?.per_page ?? 0}
            totalItems={total}
          />
          <RPagination
            ariaLabel="Open orders pagination"
            currentPage={page}
            isLoading={openOrdersQuery.isFetching}
            onPageChange={setPage}
            totalPages={totalPages}
          />
        </div>
      ) : null}
    </div>
  );
}
