import { spawn } from "node:child_process";
import { chmodSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { environment, getPreferenceValues } from "@raycast/api";

/** Mirrors `Request` in helper/Controller.swift. */
export type Request = "status" | "start" | `start ${number}` | "stop" | "faster" | "slower" | `speed ${number}`;

/** Mirrors `Snapshot` in helper/Controller.swift. Speeds are in km/h. */
export interface Snapshot {
  name?: string;
  reading: { speed: number; metres: number; kcal: number; seconds: number; steps: number };
  target?: number;
  minSpeed: number;
  maxSpeed: number;
}

type Answer = Snapshot | { error: string };

// Not in the support folder: a socket path can only be 103 characters long.
const socketPath = join(tmpdir(), "raycast-treadmill.sock");

/** Sends a request to the helper, starting the helper when it is not running. */
export async function treadmill(request: Request): Promise<Snapshot> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await exchange(request);
    } catch (error) {
      if (!isNotRunning(error) || attempt >= 30) throw error;
      if (attempt === 0) startHelper();
      await sleep(100);
    }
  }
}

/** The state, or undefined when the helper has no connection. Never starts it. */
export const peek = (): Promise<Snapshot | undefined> => exchange("peek").catch(() => undefined);

function exchange(line: Request | "peek"): Promise<Snapshot> {
  return new Promise((resolve, reject) => {
    let json = "";
    const socket = connect(socketPath, () => socket.write(`${line}\n`));
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => (json += chunk));
    socket.on("error", reject);
    socket.on("end", () => {
      // One line per answer: without its end, the helper left halfway.
      if (!json.endsWith("\n")) return reject(new Error("The treadmill helper stopped"));
      const answer = JSON.parse(json) as Answer;
      if ("error" in answer) reject(new Error(answer.error));
      else resolve(answer);
    });
  });
}

function isNotRunning(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ECONNREFUSED");
}

function startHelper() {
  const binary = join(environment.assetsPath, "treadmill");
  chmodSync(binary, 0o755);
  const { name } = getPreferenceValues<Preferences>();
  const helper = spawn(binary, name ? [socketPath, name] : [socketPath], { detached: true, stdio: "ignore" });
  helper.on("error", console.error);
  helper.unref();
}
