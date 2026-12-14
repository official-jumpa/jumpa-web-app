"use client";

import { useState } from "react";
import { BillChip } from "@/components/bills/bill-chip";
import {
  type DataPlanLayout,
  DataPlanList,
} from "@/components/bills/data-plan-list";
import { FieldError } from "@/components/ui/field-error";
import { DATA_PERIODS, type DataPlan, type DataPlanPeriod } from "@/lib/bills";

/** Period chips over the number's bundles for that period. */
export function DataPlanPicker({
  phone,
  selected,
  error,
  onSelect,
  onNetworkDetected,
  onPeriodChange,
  plansUrl,
  layout,
}: {
  phone: string;
  selected: DataPlan | null;
  error?: string;
  onSelect: (plan: DataPlan) => void;
  onNetworkDetected: (network: string) => void;
  /** Fires when another period is opened, so the last one's pick and message can go. */
  onPeriodChange?: () => void;
  plansUrl?: string;
  layout?: DataPlanLayout;
}) {
  const [period, setPeriod] = useState<DataPlanPeriod>("monthly");

  const openPeriod = (next: DataPlanPeriod) => {
    if (next === period) return;
    setPeriod(next);
    onPeriodChange?.();
  };

  return (
    <>
      <div className="mt-4.25 flex gap-2">
        {DATA_PERIODS.map((entry) => (
          <BillChip
            key={entry.value}
            active={entry.value === period}
            onClick={() => openPeriod(entry.value)}
          >
            {entry.label}
          </BillChip>
        ))}
      </div>

      <div className="mt-6.25 flex flex-col gap-2">
        <FieldError>{error}</FieldError>
        <DataPlanList
          phone={phone}
          period={period}
          selected={selected}
          onSelect={onSelect}
          onNetworkDetected={onNetworkDetected}
          plansUrl={plansUrl}
          layout={layout}
        />
      </div>
    </>
  );
}
