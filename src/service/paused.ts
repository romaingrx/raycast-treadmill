import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { dayOf } from "../protocol/walks";

const Pause = z.object({ speed: z.number(), at: z.iso.datetime() });

/** The speed before a pause. */
export interface PausedSpeed {
  get(): number | undefined;
  set(speed: number | undefined): void;
}

/** Kept in a file, as a long pause outlives the service. It ends with the day. */
export class SavedPausedSpeed implements PausedSpeed {
  private readonly file: string;

  constructor(folder: string) {
    this.file = join(folder, "pause.json");
  }

  get(): number | undefined {
    try {
      const { speed, at } = Pause.parse(JSON.parse(readFileSync(this.file, "utf8")));
      return dayOf(at) === dayOf(new Date()) ? speed : undefined;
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
