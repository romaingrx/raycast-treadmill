import { Icon } from "@raycast/api";
import { runAction, type TreadmillAction } from "./raycast/action";
import { describeSpeed, STEP } from "./raycast/speed";

export const faster: TreadmillAction = {
  command: "faster",
  title: "Faster",
  icon: Icon.ChevronUp,
  shortcut: { modifiers: ["cmd"], key: "arrowUp" },
  request: { type: "changeSpeed", delta: STEP },
  isAvailable: ({ moving }) => moving,
  progress: "Going faster…",
  done: describeSpeed,
};

export default () => runAction(faster);
