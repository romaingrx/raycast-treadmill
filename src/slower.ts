import { Icon } from "@raycast/api";
import { runAction, type TreadmillAction } from "./raycast/action";
import { describeSpeed, STEP } from "./raycast/speed";

export const slower: TreadmillAction = {
  command: "slower",
  title: "Slower",
  icon: Icon.ChevronDown,
  shortcut: { modifiers: ["cmd"], key: "arrowDown" },
  request: { type: "changeSpeed", delta: -STEP },
  isAvailable: ({ moving }) => moving,
  progress: "Slowing down…",
  done: describeSpeed,
};

export default () => runAction(slower);
