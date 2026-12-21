import { Icon, type LaunchProps } from "@raycast/api";
import { runAction, type TreadmillAction } from "./raycast/action";
import { formatSpeed, parseSpeed } from "./raycast/speed";

export const start: TreadmillAction = {
  command: "start",
  title: "Start",
  icon: Icon.Play,
  request: { type: "start" },
  isAvailable: ({ canStart }) => canStart,
  progress: "Starting the treadmill…",
  done: ({ target }) => (target ? `Treadmill started, going to ${formatSpeed(target)}` : "Treadmill started"),
};

export default ({ arguments: { speed } }: LaunchProps<{ arguments: Arguments.Start }>) =>
  runAction(start, () => ({ type: "start", speed: speed ? parseSpeed(speed) : undefined }));
