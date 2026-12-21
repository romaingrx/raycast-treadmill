import { LaunchProps } from "@raycast/api";
import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";
import { formatSpeed, parseSpeed } from "./raycast/speed";

export default ({ arguments: { speed } }: LaunchProps<{ arguments: Arguments.Start }>) =>
  run("Starting the treadmill…", async () => {
    const { target } = await treadmill({ type: "start", speed: speed ? parseSpeed(speed) : undefined });
    return target ? `Treadmill started, going to ${formatSpeed(target)}` : "Treadmill started";
  });
