import type { Request, Snapshot } from "../protocol/messages";
import type { Belt } from "./belt";
import type { Connection } from "./connection";

export interface Treadmill {
  readonly connection: Connection;
  readonly belt: Belt;
  snapshot(): Snapshot;
}

export type RequestOf = { [R in Request as R["type"]]: R };

/** Answers with the state afterwards, unless it returns another one. */
type Actions = {
  [T in keyof RequestOf]: (treadmill: Treadmill, request: RequestOf[T]) => Promise<Snapshot | void>;
};

/** What the service does for each request. The types demand one entry for each. */
export const ACTIONS: Actions = {
  peek: async () => {},
  status: ({ connection }) => connection.connect(),
  start: ({ belt }, { speed }) => belt.start(speed),
  stop: ({ belt }) => belt.stop(),
  pause: ({ belt }) => belt.pause(),
  setSpeed: ({ belt }, { speed }) => belt.setSpeed(speed),
  changeSpeed: ({ belt }, { delta }) => belt.changeSpeed(delta),
  toggleSound: async ({ belt, connection, snapshot }) => {
    await connection.connect();
    if (belt.busy || connection.moving) throw new Error("Stop the belt first");
    if (connection.switchingSound) throw new Error("The treadmill is still switching its sound");
    const before = snapshot(); // The connection is gone afterwards.
    return { ...before, sound: await connection.toggleSound() };
  },
};
