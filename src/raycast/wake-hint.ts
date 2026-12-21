import type { Toast } from "@raycast/api";
import { peek } from "./treadmill";

export const WAKE_HINT = "If the treadmill is asleep, press its remote.";
/** A treadmill that is awake is mostly found within this time. */
const FOUND_MS = 4000;

/** Does the work, and says how to wake the treadmill when connecting takes long. */
export async function withWakeHint<T>(toast: Toast, work: Promise<T>): Promise<T> {
  let done = false;
  const timer = setTimeout(async () => {
    const connected = await peek();
    if (!connected && !done) toast.message = WAKE_HINT;
  }, FOUND_MS);
  try {
    return await work;
  } finally {
    done = true;
    clearTimeout(timer);
  }
}
