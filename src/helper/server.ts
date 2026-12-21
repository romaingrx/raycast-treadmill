import { once } from "node:events";
import { rm } from "node:fs/promises";
import { connect, createServer, type Server, type Socket } from "node:net";
import { createInterface } from "node:readline";

const MAX_LINE_MS = 5000;

/** Serves one line per connection. Undefined when another helper already does. */
export async function serve(path: string, answer: (line: string) => Promise<string>): Promise<Server | undefined> {
  if (await isServed(path)) return undefined;
  await rm(path, { force: true }); // Left behind by a helper that crashed.
  process.umask(0o177); // Only this user may move the belt.
  const server = createServer((socket) => void respond(socket, answer));
  server.listen(path);
  await once(server, "listening");
  return server;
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

async function isServed(path: string): Promise<boolean> {
  const socket = connect(path);
  try {
    await once(socket, "connect");
    return true;
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
}
