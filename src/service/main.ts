// Keeps the Bluetooth connection between commands, so that they take effect at
// once. Usage: node service.js [<Bluetooth name>]
import { setTimeout as sleep } from "node:timers/promises";
import { Request, type Response, SOCKET_PATH } from "../protocol/messages";
import { Controller } from "./controller";
import { NobleAdapter } from "./bluetooth/noble-adapter";
import { serve } from "./server";

// A treadmill takes one connection at a time, and its phone app may want it.
const IDLE_MS = 120_000;

const controller = new Controller(new NobleAdapter(process.argv[2]), (message) =>
  console.log(new Date().toISOString(), message),
);
let lastActive = performance.now();
let pending = 0;

async function respond(line: string): Promise<Response> {
  pending++;
  try {
    const request = Request.parse(JSON.parse(line));
    if (request.type !== "peek") lastActive = performance.now();
    return { ok: true, snapshot: await controller.handle(request) };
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
    if (controller.moving) lastActive = performance.now();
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
