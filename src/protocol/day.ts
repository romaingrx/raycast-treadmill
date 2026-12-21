// What the treadmill counted today. The service writes it to a file, so that the
// commands can read it while no treadmill is near.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Counts } from "./messages";

export const Day = z.object({
  /** In local time, as YYYY-MM-DD. */
  date: z.string(),
  total: Counts,
  /** What the treadmill said last. It starts again at zero after a stop. */
  last: Counts,
});
export type Day = z.infer<typeof Day>;

export const dayFile = (folder: string): string => join(folder, "day.json");

/** Swedish dates look like 2026-01-31. */
export const today = (): string => new Date().toLocaleDateString("sv-SE");

/** The last day with a walk, or undefined when there is none yet. */
export function readDay(folder: string): Day | undefined {
  try {
    return Day.parse(JSON.parse(readFileSync(dayFile(folder), "utf8")));
  } catch {
    return undefined;
  }
}
