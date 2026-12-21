import { Icon } from "@raycast/api";
import { runAction, type TreadmillAction } from "./raycast/action";
import { stepsToday } from "./raycast/today";

export const pause: TreadmillAction = {
  command: "pause",
  title: "Pause",
  icon: Icon.Pause,
  shortcut: { modifiers: ["cmd", "shift"], key: "p" },
  request: { type: "pause" },
  isAvailable: ({ moving }) => moving,
  progress: "Pausing, or use the remote…",
  done: () => `Treadmill paused, ${stepsToday()}`,
};

export default () => runAction(pause);
