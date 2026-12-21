import { LaunchProps } from "@raycast/api";
import { changeSpeed } from "./lib/run";
import { parseSpeed } from "./lib/speed";

export default ({ arguments: { speed } }: LaunchProps<{ arguments: Arguments.Speed }>) =>
  changeSpeed(() => ({ type: "setSpeed", speed: parseSpeed(speed) }));
