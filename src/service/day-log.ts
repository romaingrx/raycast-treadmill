import { renameSync, writeFileSync } from "node:fs";
import { type Day, dayFile, readDay, today } from "../protocol/day";
import type { Counts } from "../protocol/messages";

const NOTHING: Counts = { metres: 0, seconds: 0, kcal: 0, steps: 0 };

/** Adds up the whole day, over any number of stops, pauses and lost connections. */
export class DayLog {
  private day: Day;

  constructor(private readonly folder: string) {
    this.day = readDay(folder) ?? { date: today(), total: NOTHING, last: NOTHING };
  }

  /** Takes what the treadmill counted in its current session, as far as it says. */
  add(counts: Partial<Counts>): void {
    const { last } = this.day;
    const now = { ...last, ...counts };
    const date = today();
    if (date === this.day.date && String(Object.values(now)) === String(Object.values(last))) return;
    const before = date === this.day.date ? this.day.total : NOTHING;
    // A counter that went down belongs to a new session.
    const total = (key: keyof Counts) => before[key] + now[key] - (now[key] < last[key] ? 0 : last[key]);
    this.day = {
      date,
      total: { metres: total("metres"), seconds: total("seconds"), kcal: total("kcal"), steps: total("steps") },
      last: now,
    };
    this.save();
  }

  private save(): void {
    const file = dayFile(this.folder);
    writeFileSync(`${file}.new`, JSON.stringify(this.day));
    renameSync(`${file}.new`, file); // A command may read it at any time.
  }
}
