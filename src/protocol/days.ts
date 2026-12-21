// What the treadmill counted on each day. It is in a file, so that the commands
// can read it while no treadmill is near.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Counts } from "./messages";

export const NOTHING: Counts = { metres: 0, seconds: 0, kcal: 0, steps: 0 };

const Days = z.object({
  /** By date in local time, as YYYY-MM-DD. */
  totals: z.record(z.string(), Counts),
  /** What the treadmill said last. It starts again at zero after a stop. */
  last: Counts,
});
export type Days = z.infer<typeof Days>;

/** Swedish dates look like 2026-01-31. */
export const today = (): string => new Date().toLocaleDateString("sv-SE");

const fileIn = (folder: string): string => join(folder, "days.json");

export function readDays(folder: string): Days {
  let text: string;
  try {
    text = readFileSync(fileIn(folder), "utf8");
  } catch {
    return { totals: {}, last: NOTHING }; // No walk yet.
  }
  return Days.parse(JSON.parse(text));
}

export function writeDays(folder: string, days: Days): void {
  const file = fileIn(folder);
  const draft = `${file}.${process.pid}`;
  writeFileSync(draft, JSON.stringify(days));
  renameSync(draft, file); // Someone may read it at any time.
}

/** The walk under way counts from here on. */
export function resetToday(folder: string): void {
  const { totals, last } = readDays(folder);
  writeDays(folder, { totals: { ...totals, [today()]: NOTHING }, last });
}
