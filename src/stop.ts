import { Icon } from "@raycast/api";
import { runAction, type TreadmillAction } from "./raycast/action";
import { stepsToday } from "./raycast/today";

export const stop: TreadmillAction = {
  command: "stop",
  title: "Stop",
  icon: Icon.Stop,
  shortcut: { modifiers: ["cmd", "shift"], key: "." },
  request: { type: "stop" },
  isAvailable: () => true, // Also when nobody knows what the belt does.
  progress: "Stopping, or use the remote…",
  done: () => `Treadmill stopped, ${stepsToday()}`,
};

export default () => runAction(stop);
