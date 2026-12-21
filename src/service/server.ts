import { once } from "node:events";
import { constants, openSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { createInterface } from "node:readline";

const MAX_LINE_MS = 5000;
/** From fcntl.h on macOS. Node passes it on, but does not name it. */
const O_EXLOCK = 0x20;

/** Serves one line per connection. Undefined when another service already does. */
export async function serve(path: string, answer: (line: string) => Promise<string>): Promise<Server | undefined> {
  process.umask(0o177); // Only this user may move the belt.
  if (!lock(`${path}.lock`)) return undefined;
  await rm(path, { force: true }); // Left behind by a service that crashed.
  const server = createServer((socket) => void respond(socket, answer));
  server.listen(path);
  await once(server, "listening");
  return server;
}

/** Holds the file until this process ends, however it ends. */
function lock(path: string): boolean {
  try {
    openSync(path, constants.O_CREAT | constants.O_RDWR | constants.O_NONBLOCK | O_EXLOCK, 0o600);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EAGAIN") return false;
    throw error;
  }
}

async function respond(socket: Socket, answer: (line: string) => Promise<string>): Promise<void> {
  socket.on("error", () => socket.destroy()); // A client may leave before its answer.
  socket.setTimeout(MAX_LINE_MS, () => socket.destroy());
  for await (const line of createInterface({ input: socket })) {
    socket.setTimeout(0);
    socket.end(`${await answer(line)}\n`);
    return;
  }
}
