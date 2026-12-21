import { add, dayOf, NOTHING, readWalks, type Walk, writeWalks } from "../protocol/walks";
import type { Counts } from "../protocol/messages";

/** A longer break starts a new walk. */
export const BREAK_MS = 60_000;

/**
 * Adds what the treadmill counted since the last time to the walk under way, over
 * any number of lost connections. Reads the file each time, as a command may have
 * reset the day.
 */
export function record(folder: string, counts: Partial<Counts>): void {
  const { walks, last } = readWalks(folder);
  const now = { ...last, ...counts };
  // A counter that went down belongs to a new session.
  const since = (key: keyof Counts) => (now[key] < last[key] ? now[key] : now[key] - last[key]);
  const added = { metres: since("metres"), seconds: since("seconds"), kcal: since("kcal"), steps: since("steps") };
  const hasMore = Object.values(added).some((count) => count > 0);
  const isReset = now.seconds < last.seconds || now.steps < last.steps || now.metres < last.metres;
  if (hasMore) writeWalks(folder, { walks: extend(walks, added), last: now });
  else if (isReset) writeWalks(folder, { walks, last: now });
}

function extend(walks: Walk[], added: Counts): Walk[] {
  const now = new Date();
  const end = now.toISOString();
  const current = walks.at(-1);
  const goesOn =
    current && !current.sent && +now - Date.parse(current.end) < BREAK_MS && dayOf(current.start) === dayOf(now);
  if (goesOn) return [...walks.slice(0, -1), { ...current, ...add(current, added), end }];
  // It may have been under way for a while without a connection.
  const start = new Date(+now - added.seconds * 1000).toISOString();
  return [...walks, { ...add(NOTHING, added), start, end, sent: false }];
}
