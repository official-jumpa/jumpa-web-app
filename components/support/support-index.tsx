import { SupportOptionList } from "@/components/support/support-options";
import { ScreenHeader } from "@/components/ui/screen-header";

/**
 * The chooser as a screen, for a direct load and for the Settings row. The
 * design raises it as a sheet over home; both render the same list.
 */
export function SupportIndex() {
  return (
    <div className="px-4.5 pt-[calc(env(safe-area-inset-top)+21px)] pb-12">
      <ScreenHeader back="/profile/settings" title="Help & Support" titleWeight="medium" />

      <div className="mt-6">
        <SupportOptionList />
      </div>
    </div>
  );
}
