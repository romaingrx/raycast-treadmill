import { LaunchProps } from "@raycast/api";
import { changeSpeed } from "./raycast/run";
import { parseSpeed } from "./raycast/speed";

export default ({ arguments: { speed } }: LaunchProps<{ arguments: Arguments.Speed }>) =>
  changeSpeed(() => ({ type: "setSpeed", speed: parseSpeed(speed) }));
