import { NOTHING, readDays, today, writeDays } from "../protocol/days";
import type { Counts } from "../protocol/messages";

/**
 * Adds what the treadmill counted to the total of today, over any number of
 * stops, pauses and lost connections. Reads the file each time, as a command may
 * have reset the day.
 */
export function record(folder: string, counts: Partial<Counts>): void {
  const { totals, last } = readDays(folder);
  const now = { ...last, ...counts };
  // A counter that went down belongs to a new session.
  const added = (key: keyof Counts) => (now[key] < last[key] ? now[key] : now[key] - last[key]);
  if (now.metres === last.metres && now.seconds === last.seconds && now.kcal === last.kcal && now.steps === last.steps)
    return;
  const { metres, seconds, kcal, steps } = totals[today()] ?? NOTHING;
  const total = {
    metres: metres + added("metres"),
    seconds: seconds + added("seconds"),
    kcal: kcal + added("kcal"),
    steps: steps + added("steps"),
  };
  writeDays(folder, { totals: { ...totals, [today()]: total }, last: now });
}
