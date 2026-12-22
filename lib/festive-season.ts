/** Lagos calendar, so the server and every phone agree on the day. */
const TIME_ZONE = "Africa/Lagos";

/** Christmas runs through December; New Year covers 1–2 January. */
export type FestivePhase = "christmas" | "new-year";

export interface Greeting {
  text: string;
  emoji: string;
}

export const FESTIVE_GREETINGS: Record<FestivePhase, Greeting> = {
  christmas: { text: "Merry Christmas", emoji: "🎄" },
  "new-year": { text: "Happy New Year", emoji: "🎉" },
};

const LAGOS_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  month: "numeric",
  day: "numeric",
});

/** The festive phase `now` falls in, or null outside 1 December – 2 January. Recurs every year. */
export function festivePhase(now: Date): FestivePhase | null {
  const parts = LAGOS_DAY.formatToParts(now);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  if (month === 12) return "christmas";
  if (month === 1 && day <= 2) return "new-year";
  return null;
}
