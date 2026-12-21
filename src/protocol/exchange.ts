import { once } from "node:events";
import { connect } from "node:net";
import { text } from "node:stream/consumers";
import { type Message, Response, type Snapshot, SOCKET_PATH } from "./messages";

/** Sends one message to the service, and returns its answer. */
export async function exchange(message: Message): Promise<Snapshot> {
  const socket = connect(SOCKET_PATH);
  await once(socket, "connect");
  socket.write(`${JSON.stringify(message)}\n`);
  const answer = await text(socket);
  if (!answer) throw new Error("The treadmill service stopped");
  const response = Response.parse(JSON.parse(answer));
  if (!response.ok) throw new Error(response.error);
  return response.snapshot;
}

/** Whether exchange failed because there is no service. */
export function isNotRunning(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ECONNREFUSED");
}
