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

export async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The treadmill does not answer")), timeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
