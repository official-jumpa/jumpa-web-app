"use client";

import { useEffect, useState } from "react";
import { EyeIcon } from "@/components/ui/icons/eye";
import { EyeOffIcon } from "@/components/ui/icons/eye-off";

/** Stands in for the digits while the amount is hidden. */
const MASK = "*".repeat(6);

/**One account's amount. When `visible` is passed (from Home's hero eye toggle) */
export function FiatBalance({
  amount,
  label,
  visible: controlledVisible,
}: {
  amount: string;
  label: string;
  visible?: boolean;
}) {
  const [localVisible, setLocalVisible] = useState(false);
  const isControlled = controlledVisible !== undefined;
  const visible = isControlled ? controlledVisible : localVisible;
  const ToggleIcon = visible ? EyeOffIcon : EyeIcon;

  useEffect(() => {
    if (isControlled) return;
    try {
      const saved = localStorage.getItem("jumpa_balance_visible");
      if (saved !== null) {
        setLocalVisible(saved === "true");
      }
    } catch { }
  }, [isControlled]);

  return (
    <span className="flex items-center gap-2 text-jumpa-black">
      <span className="text-base leading-5.25 font-semibold">
        {visible ? amount : MASK}
      </span>
      {!isControlled ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setLocalVisible((on) => !on);
          }}
          aria-label={`${visible ? "Hide" : "Show"} your ${label} balance`}
          className="cursor-pointer tap active:scale-90"
        >
          <ToggleIcon className="size-4" />
        </button>
      ) : null}
    </span>
  );
}
