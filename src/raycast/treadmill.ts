import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { environment, getPreferenceValues } from "@raycast/api";
import { exchange, isNotRunning } from "../protocol/exchange";
import type { Request, Snapshot } from "../protocol/messages";

const START_ATTEMPTS = 50;
const RETRY_MS = 100;
/** An old service may still be leaving when the first one tries to start. */
const RESTART_EVERY = 10;

/** Sends a request to the service, starting the service when it is not running. */
export async function treadmill(request: Request): Promise<Snapshot> {
  const { name } = getPreferenceValues<Preferences>();
  for (let attempt = 0; ; attempt++) {
    try {
      return await exchange({ request, treadmillName: name || undefined });
    } catch (error) {
      if (!isNotRunning(error) || attempt >= START_ATTEMPTS) throw error;
      if (attempt % RESTART_EVERY === 0) startService();
      await sleep(RETRY_MS);
    }
  }
}

/** The state, or undefined when the service has no connection. Never starts it. */
export const peek = (): Promise<Snapshot | undefined> => exchange({ request: { type: "peek" } }).catch(() => undefined);

function startService(): void {
  const script = join(environment.assetsPath, "service", "service.js");
  mkdirSync(environment.supportPath, { recursive: true });
  const log = openSync(join(environment.supportPath, "service.log"), "a");
  const service = spawn(process.execPath, [script, environment.supportPath], {
    detached: true,
    stdio: ["ignore", log, log],
  });
  closeSync(log);
  service.on("error", console.error);
  service.unref();
}
