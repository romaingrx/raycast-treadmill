import { setTimeout as sleep } from "node:timers/promises";
import { Cache } from "@raycast/api";
import { peek, treadmill } from "./treadmill";

/** Not all the time: a search uses the Bluetooth radio for up to 25 seconds. */
const SEARCH_EVERY_MS = 60_000;
const LAST_SEARCH = "last-search";
/** Enough to hand over the request. The service goes on without this command. */
const HAND_OVER_MS = 3000;

const cache = new Cache();

/** Call it often: the service leaves by itself when nobody asks for the treadmill. */
export async function stayConnected(): Promise<void> {
  if (!(await peek())) {
    const lastSearch = Number(cache.get(LAST_SEARCH) ?? 0);
    if (Date.now() - lastSearch < SEARCH_EVERY_MS) return;
    cache.set(LAST_SEARCH, String(Date.now()));
  }
  // Not finding it is normal here: it may be off.
  await Promise.race([treadmill({ type: "status" }).catch(() => {}), sleep(HAND_OVER_MS)]);
}
