import Link from "next/link";
import { Fragment } from "react";
import { TransactionEmpty } from "@/components/transactions/transaction-empty";
import {
  TransactionRow,
  TransactionRule,
} from "@/components/transactions/transaction-row";
import type { Transaction } from "@/lib/wallet";
import { HomeSection } from "./home-section";

/** Placeholder rows cut to the history row: disc, two lines, amount. */
function RowsSkeleton() {
  return (
    <div aria-hidden="true" className="flex animate-pulse flex-col gap-2.5">
      {[0, 1, 2].map((row) => (
        <Fragment key={row}>
          {row > 0 ? <TransactionRule /> : null}
          <div className="flex h-10.5 items-center gap-3">
            <span className="size-8 shrink-0 rounded-full bg-jumpa-neutral-200" />
            <span className="flex flex-1 flex-col gap-1.5">
              <span className="h-2.5 w-28 rounded-pill bg-jumpa-neutral-200" />
              <span className="h-2 w-40 rounded-pill bg-jumpa-neutral-200" />
            </span>
            <span className="h-2.5 w-14 rounded-pill bg-jumpa-neutral-200" />
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/** Recent activity in the history screen's own rows, or the empty state for new wallets. */
export function TransactionHistory({
  transactions,
  loading = false,
}: {
  transactions: Transaction[];
  loading?: boolean;
}) {
  return (
    <HomeSection
      title="Transaction History"
      className="gap-4"
      action={
        <Link prefetch href="/transactions" className="tap active:scale-95">
          See All
        </Link>
      }
    >
      <div className="flex flex-col gap-2.5 rounded-surface border border-jumpa-neutral-60 bg-jumpa-neutral-50 px-4 py-4">
        {loading ? (
          <RowsSkeleton />
        ) : transactions.length === 0 ? (
          <TransactionEmpty />
        ) : (
          transactions.map((transaction, index) => (
            <Fragment key={transaction.id || (transaction as any)._id || index}>
              {index > 0 ? <TransactionRule /> : null}
              <TransactionRow transaction={transaction} variant="history" />
            </Fragment>
          ))
        )}
      </div>
    </HomeSection>
  );
}
