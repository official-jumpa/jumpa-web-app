import { CheckIcon } from "@/components/ui/icons/check";

/** Line under the account number: being looked up, then the holder's name. */
export function FieldStatus({ name }: { name?: string }) {
  if (!name) {
    return (
      <p
        role="status"
        className="animate-pulse text-xs leading-4 text-jumpa-plum-500"
      >
        Verifying account…
      </p>
    );
  }
  return (
    <p
      role="status"
      className="flex animate-rise items-center gap-1.5 text-xs leading-4 font-medium text-jumpa-success-800"
    >
      <CheckIcon className="size-4 shrink-0" />
      <span className="truncate">{name}</span>
    </p>
  );
}
