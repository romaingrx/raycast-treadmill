import { setTimeout as sleep } from "node:timers/promises";

const POLL_MS = 50;

/** Polls until the condition holds. False on a timeout, throws when aborted. */
export async function waitUntil(condition: () => boolean, timeoutMs: number, signal?: AbortSignal): Promise<boolean> {
  const deadline = performance.now() + timeoutMs;
  while (!condition()) {
    signal?.throwIfAborted();
    if (performance.now() > deadline) return false;
    await sleep(POLL_MS);
  }
  signal?.throwIfAborted();
  return true;
}
