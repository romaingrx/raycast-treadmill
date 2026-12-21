import { Icon } from "@raycast/api";
import { runAction, type TreadmillAction } from "./raycast/action";

export const toggleSound: TreadmillAction = {
  command: "toggle-sound",
  title: "Toggle Sound",
  icon: Icon.SpeakerOn,
  shortcut: { modifiers: ["cmd", "shift"], key: "m" },
  request: { type: "toggleSound" },
  isAvailable: ({ canStart }) => canStart,
  progress: "Switching the sound…",
  done: ({ sound }) => `Treadmill sound ${sound ? "on" : "off"}`,
};

export default () => runAction(toggleSound);
