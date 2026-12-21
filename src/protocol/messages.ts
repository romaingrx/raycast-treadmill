// What the Raycast commands and the service say to each other: one JSON request
// per connection, one JSON response back. All speeds are in km/h.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export const Request = z.discriminatedUnion("type", [
  /** The state, without connecting or keeping the service alive. */
  z.object({ type: z.literal("peek") }),
  z.object({ type: z.literal("status") }),
  /** Without a speed, at the one before the pause, or else at the lowest. */
  z.object({ type: z.literal("start"), speed: z.number().positive().optional() }),
  z.object({ type: z.literal("stop") }),
  /** Stands still like after a stop, but a start goes on with the same session. */
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("setSpeed"), speed: z.number().positive() }),
  z.object({ type: z.literal("changeSpeed"), delta: z.number() }),
  z.object({ type: z.literal("toggleSound") }),
]);
export type Request = z.infer<typeof Request>;

export const Message = z.object({
  request: Request,
  /** Only control the treadmill with this Bluetooth name. */
  treadmillName: z.string().optional(),
});
export type Message = z.infer<typeof Message>;

/** What a treadmill counts in a session. */
export const Counts = z.object({
  metres: z.number(),
  seconds: z.number(),
  kcal: z.number(),
  steps: z.number(),
});
export type Counts = z.infer<typeof Counts>;

export const Snapshot = z.object({
  name: z.string().optional(),
  speed: z.number(),
  /** Where the belt is going, while it ramps. */
  target: z.number().optional(),
  range: z.object({ min: z.number(), max: z.number() }),
  ...Counts.shape,
  /** Whether the pad beeps. Only known right after switching it. */
  sound: z.boolean().optional(),
});
export type Snapshot = z.infer<typeof Snapshot>;

export const Response = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), snapshot: Snapshot }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);
export type Response = z.infer<typeof Response>;

// Not in Raycast's support folder: a socket path can only be 103 characters long.
export const SOCKET_PATH = join(tmpdir(), "raycast-treadmill.sock");
