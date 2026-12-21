import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { dayOf } from "../protocol/walks";

const Pause = z.object({ speed: z.number(), at: z.iso.datetime() });
type Pause = z.infer<typeof Pause>;

/** When someone paused, and the speed before. */
export interface LastPause {
  get(): Pause | undefined;
  /** Without a speed, there is no pause to go on from. */
  set(speed: number | undefined): void;
}

/** Kept in a file, as a long pause outlives the service. It ends with the day. */
export class SavedPause implements LastPause {
  private readonly file: string;

  constructor(folder: string) {
    this.file = join(folder, "pause.json");
  }

  get(): Pause | undefined {
    try {
      const pause = Pause.parse(JSON.parse(readFileSync(this.file, "utf8")));
      return dayOf(pause.at) === dayOf(new Date()) ? pause : undefined;
    } catch {
      return undefined; // No pause, or nothing that makes sense: start slowly.
    }
  }

  set(speed: number | undefined): void {
    try {
      if (speed === undefined) rmSync(this.file, { force: true });
      else writeFileSync(this.file, JSON.stringify({ speed, at: new Date().toISOString() }));
    } catch (error) {
      console.error(error); // A stop must go on without it.
    }
  }
}
