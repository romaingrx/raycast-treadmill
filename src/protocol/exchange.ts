import { once } from "node:events";
import { connect } from "node:net";
import { text } from "node:stream/consumers";
import { type Request, Response, type Snapshot, SOCKET_PATH } from "./messages";

/** Sends one request to the service, and returns its answer. */
export async function exchange(request: Request): Promise<Snapshot> {
  const socket = connect(SOCKET_PATH);
  await once(socket, "connect");
  socket.write(`${JSON.stringify(request)}\n`);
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
