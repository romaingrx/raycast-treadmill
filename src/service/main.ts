// Keeps the Bluetooth connection between commands, so that they take effect at
// once. Usage: node service.js <folder for the walks>
import { setTimeout as sleep } from "node:timers/promises";
import { Message, type Response, SOCKET_PATH } from "../protocol/messages";
import { Controller } from "./controller";
import { NobleAdapter } from "./bluetooth/noble-adapter";
import { HEALTH_FOLDER } from "../protocol/walks";
import { sendWalks } from "./health";
import { SavedPause } from "./paused";
import { record } from "./record";
import { serve } from "./server";

// A treadmill takes one connection at a time, and its phone app may want it.
const IDLE_MS = 120_000;
const SEND_EVERY_MS = 30_000;
const KEEP_AWAKE_EVERY_MS = 60_000;

const [, , folder] = process.argv;
if (!folder) throw new Error("Give a folder for the walks");
const controller = new Controller(
  new NobleAdapter(),
  new SavedPause(folder),
  (message) => console.log(new Date().toISOString(), message),
  (counts) => safely(() => record(folder, counts)),
);
setInterval(() => safely(() => sendWalks(folder, HEALTH_FOLDER)), SEND_EVERY_MS);
setInterval(() => controller.keepAwake(), KEEP_AWAKE_EVERY_MS);

/** Counting must never get in the way of a stop. */
function safely(work: () => void): void {
  try {
    work();
  } catch (error) {
    console.error(error);
  }
}
let lastActive = performance.now();
let pending = 0;

async function respond(line: string): Promise<Response> {
  pending++;
  try {
    const { request, treadmillName } = Message.parse(JSON.parse(line));
    if (request.type !== "peek") lastActive = performance.now();
    return { ok: true, snapshot: await controller.handle(request, treadmillName) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    pending--;
  }
}

async function main(): Promise<void> {
  const server = await serve(SOCKET_PATH, async (line) => JSON.stringify(await respond(line)));
  if (!server) return;
  while (pending > 0 || performance.now() - lastActive < IDLE_MS) {
    await sleep(1000);
    if (controller.inUse) lastActive = performance.now();
  }
  server.close(); // Also removes the socket, so the next command starts a new service.
  await controller.disconnect();
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
