import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readWalks, type Walk, writeWalks } from "../protocol/walks";
import { BREAK_MS } from "./record";

/** Puts each finished walk in a file of its own, which the iPhone deletes once it has logged it. */
export function sendWalks(folder: string, healthFolder: string): void {
  if (!existsSync(healthFolder)) return;
  const { walks, last } = readWalks(folder);
  const isReady = (walk: Walk) => !walk.sent && walk.metres > 0 && Date.now() - Date.parse(walk.end) > BREAK_MS;
  const ready = walks.filter(isReady);
  if (ready.length === 0) return;
  for (const walk of ready) {
    writeFileSync(join(healthFolder, `${walk.start.replaceAll(":", "-")}.json`), JSON.stringify(toHealth(walk)));
  }
  writeWalks(folder, { walks: walks.map((walk) => (ready.includes(walk) ? { ...walk, sent: true } : walk)), last });
}

/** In the units that the shortcut gives to Apple Health. */
const toHealth = ({ start, end, metres, seconds, kcal, steps }: Walk) => ({
  start,
  end,
  minutes: seconds / 60,
  km: metres / 1000,
  kcal,
  steps,
});
