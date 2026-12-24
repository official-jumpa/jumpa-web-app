import type { ChatPlan } from "@/lib/chat";
import { AGENT_CARDS_TEXT, type AgentCardsText } from "@/lib/i18n/agent-cards";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { formatPlanForUI } from "@/lib/savings-service";
import type { ISavingsPlan } from "@/models/SavingsPlan";

/** "60 days left", or the state that has overtaken the countdown. */
function termOf(
  plan: ISavingsPlan,
  status: string,
  daysLeft: number,
  t: AgentCardsText,
) {
  if (!plan.endDate) return t.plan.noDeadline;
  if (status !== "Active") return t.plan.status[status] ?? status;
  return t.plan.daysLeft(daysLeft);
}

/** A stored (English) category in the card's language; a custom one shows as typed. */
function categoryLabel(category: string | undefined, t: AgentCardsText) {
  const english = AGENT_CARDS_TEXT[DEFAULT_LOCALE].savings.categories;
  const key = (Object.keys(english) as (keyof typeof english)[]).find(
    (k) => english[k] === category,
  );
  return key ? t.savings.categories[key] : category;
}

/**
 * One saved plan in the shape the chat draws it. It goes through
 * `formatPlanForUI`, so a plan reads the same in the transcript as it does on
 * the savings screens and the two can never disagree.
 */
export function toChatPlan(
  plan: ISavingsPlan,
  reply: string,
  t: AgentCardsText,
): ChatPlan {
  const ui = formatPlanForUI(plan);

  return {
    id: ui.id,
    name: ui.name,
    kind: t.plan.kind[ui.kind] ?? t.plan.kind.individual,
    category: categoryLabel(plan.category, t),
    saved: ui.saved,
    target: ui.target,
    percent: ui.percent,
    term: termOf(plan, ui.status, ui.daysLeft, t),
    reply,
  };
}
