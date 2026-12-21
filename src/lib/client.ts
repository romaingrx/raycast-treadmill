import { spawn } from "node:child_process";
import { once } from "node:events";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { environment, getPreferenceValues } from "@raycast/api";
import { type Request, Response, type Snapshot, SOCKET_PATH } from "../shared/protocol";

const START_ATTEMPTS = 50;
const RETRY_MS = 100;
/** An old helper may still be leaving when the first one tries to start. */
const RESTART_EVERY = 10;

/** Sends a request to the helper, starting the helper when it is not running. */
export async function treadmill(request: Request): Promise<Snapshot> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await exchange(request);
    } catch (error) {
      if (!isNotRunning(error) || attempt >= START_ATTEMPTS) throw error;
      if (attempt % RESTART_EVERY === 0) startHelper();
      await sleep(RETRY_MS);
    }
  }
}

/** The state, or undefined when the helper has no connection. Never starts it. */
export const peek = (): Promise<Snapshot | undefined> => exchange({ type: "peek" }).catch(() => undefined);

async function exchange(request: Request): Promise<Snapshot> {
  const socket = connect(SOCKET_PATH);
  await once(socket, "connect");
  socket.write(`${JSON.stringify(request)}\n`);
  const answer = await text(socket);
  if (!answer) throw new Error("The treadmill helper stopped");
  const response = Response.parse(JSON.parse(answer));
  if (!response.ok) throw new Error(response.error);
  return response.snapshot;
}

function isNotRunning(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ECONNREFUSED");
}

function startHelper(): void {
  const { name } = getPreferenceValues<Preferences>();
  const script = join(environment.assetsPath, "helper", "helper.js");
  mkdirSync(environment.supportPath, { recursive: true });
  const log = openSync(join(environment.supportPath, "helper.log"), "a");
  const helper = spawn(process.execPath, name ? [script, name] : [script], {
    detached: true,
    stdio: ["ignore", log, log],
  });
  closeSync(log);
  helper.on("error", console.error);
  helper.unref();
}
