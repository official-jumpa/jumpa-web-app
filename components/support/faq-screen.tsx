import { FaqList } from "@/components/support/faq-list";
import { ScreenHeader } from "@/components/ui/screen-header";
import { supportHref } from "@/lib/support";

/** `/support?view=faqs`. */
export function FaqScreen() {
  return (
    <div className="px-4.5 pb-12">
      <ScreenHeader
        sticky
        back={supportHref()}
        brand
        center={
          <h1 className="text-base leading-4.5 font-semibold text-jumpa-black">
            Jumpa FAQs
          </h1>
        }
      />

      <div className="mt-4">
        <FaqList />
      </div>
    </div>
  );
}
