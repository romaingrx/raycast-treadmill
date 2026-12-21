// Every walk so far. They are in a file, so that the commands can read them
// while no treadmill is near.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { Counts } from "./messages";

export const NOTHING: Counts = { metres: 0, seconds: 0, kcal: 0, steps: 0 };

export const Walk = z.object({
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  ...Counts.shape,
  /** Whether the iPhone can log it in Apple Health. */
  sent: z.boolean().default(false),
});
export type Walk = z.infer<typeof Walk>;

const WalkLog = z.object({
  /** Oldest first. */
  walks: z.array(Walk),
  /** What the treadmill said last. It starts again at zero after a stop. */
  last: Counts,
});
export type WalkLog = z.infer<typeof WalkLog>;

/** In the iCloud folder of Shortcuts, which the iPhone sees too. Walks go there only when it exists. */
export const HEALTH_FOLDER = join(
  homedir(),
  "Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents/Treadmill",
);

/** In local time, as YYYY-MM-DD, which is how Swedish dates look. */
export const dayOf = (time: string | Date): string => new Date(time).toLocaleDateString("sv-SE");

const fileIn = (folder: string): string => join(folder, "walks.json");

export function readWalks(folder: string): WalkLog {
  let text: string;
  try {
    text = readFileSync(fileIn(folder), "utf8");
  } catch {
    return { walks: [], last: NOTHING }; // No walk yet.
  }
  return WalkLog.parse(JSON.parse(text));
}

export function writeWalks(folder: string, log: WalkLog): void {
  const file = fileIn(folder);
  const draft = `${file}.${process.pid}`;
  writeFileSync(draft, JSON.stringify(log));
  renameSync(draft, file); // Someone may read it at any time.
}

/** The walk under way counts from here on. */
export function deleteToday(folder: string): void {
  const { walks, last } = readWalks(folder);
  writeWalks(folder, { walks: walks.filter(({ start }) => dayOf(start) !== dayOf(new Date())), last });
}

export const add = (a: Counts, b: Counts): Counts => ({
  metres: a.metres + b.metres,
  seconds: a.seconds + b.seconds,
  kcal: a.kcal + b.kcal,
  steps: a.steps + b.steps,
});

export const totalOn = (day: string, walks: Walk[]): Counts =>
  walks.filter(({ start }) => dayOf(start) === day).reduce<Counts>(add, NOTHING);
