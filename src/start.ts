import { LaunchProps } from "@raycast/api";
import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";
import { formatSpeed, parseSpeed } from "./raycast/speed";

export default ({ arguments: { speed } }: LaunchProps<{ arguments: Arguments.Start }>) =>
  run("Starting the treadmill…", async () => {
    if (!speed) {
      await treadmill({ type: "start" });
      return "Treadmill started";
    }
    const target = parseSpeed(speed);
    await treadmill({ type: "start", speed: target });
    return `Treadmill started, going to ${formatSpeed(target)}`;
  });
