import type { LaunchProps } from "@raycast/api";
import { run } from "./raycast/run";
import { describeSpeed, parseSpeed } from "./raycast/speed";
import { treadmill } from "./raycast/treadmill";

export default ({ arguments: { speed } }: LaunchProps<{ arguments: Arguments.Speed }>) =>
  run("Changing speed…", async () => describeSpeed(await treadmill({ type: "setSpeed", speed: parseSpeed(speed) })));
