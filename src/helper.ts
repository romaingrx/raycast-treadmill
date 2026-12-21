import { spawn } from "node:child_process";
import { chmodSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { environment, showHUD, showToast, Toast } from "@raycast/api";

export interface State {
  error?: string;
  name?: string;
  reading?: { speed: number; metres: number; kcal: number; seconds: number; steps: number };
  target?: number;
  minSpeed?: number;
  maxSpeed?: number;
}

// Not in the support folder: a socket path can only be 103 characters long.
const socketPath = join(tmpdir(), "raycast-treadmill.sock");

function ask(line: string): Promise<State> {
  return new Promise((resolve, reject) => {
    let answer = "";
    const socket = connect(socketPath, () => socket.write(`${line}\n`));
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => (answer += chunk));
    socket.on("error", reject);
    socket.on("end", () => {
      try {
        resolve(JSON.parse(answer));
      } catch {
        reject(new Error("The treadmill helper stopped"));
      }
    });
  });
}

const notRunning = (error: unknown) => ["ENOENT", "ECONNREFUSED"].includes((error as NodeJS.ErrnoException).code ?? "");

/** Asks the helper, starting it first when it is not running. */
export async function treadmill(line: string): Promise<State> {
  for (let attempt = 0; ; attempt++) {
    try {
      const state = await ask(line);
      if (state.error) throw new Error(state.error);
      return state;
    } catch (error) {
      if (!notRunning(error) || attempt >= 30) throw error;
      if (attempt === 0) {
        const binary = join(environment.assetsPath, "treadmill");
        chmodSync(binary, 0o755);
        const child = spawn(binary, [socketPath], { detached: true, stdio: "ignore" });
        child.on("error", console.error);
        child.unref();
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

/** The state if the helper is running, without starting it. */
export async function peek(): Promise<State | undefined> {
  try {
    return await ask("peek");
  } catch {
    return undefined;
  }
}

/** Returns the speed the person typed, or throws when it is not a number. */
export function parseSpeed(text: string): number {
  const speed = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(speed)) throw new Error("Give the speed as a number, such as 3.5");
  return speed;
}

export const kmh = (speed: number) => `${speed.toFixed(1)} km/h`;

/** Runs a command that has no window, and says how it went. */
export async function run(title: string, work: () => Promise<string>) {
  await showToast({ style: Toast.Style.Animated, title });
  try {
    await showHUD(await work());
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: error instanceof Error ? error.message : String(error) });
  }
}
