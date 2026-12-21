import type { Action, Image } from "@raycast/api";
import type { Request, Snapshot } from "../protocol/messages";
import { run } from "./run";
import { treadmill } from "./treadmill";
import { withWakeHint } from "./wake-hint";

/** What the belt does, as far as it matters for what someone can do. */
export interface BeltState {
  moving: boolean;
  /** Not while it moves, and not while a start or a stop is under way. */
  canStart: boolean;
}

/** Something to do with the treadmill: a command, an entry in the window, and one in the menu bar. */
export interface TreadmillAction {
  /** Its name in package.json. */
  command: string;
  title: string;
  icon: Image.ImageLike;
  shortcut?: Action.Props["shortcut"];
  request: Request;
  isAvailable(belt: BeltState): boolean;
  progress: string;
  /** Says how it went. */
  done(snapshot: Snapshot): string;
}

/** Runs it as a command. The request can come from what the person typed. */
export const runAction = (
  { progress, done, request }: TreadmillAction,
  typed: () => Request = () => request,
): Promise<void> => run(progress, async (toast) => done(await withWakeHint(toast, treadmill(typed()))));
