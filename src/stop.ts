import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";

export default () =>
  run("Stopping, or use the remote…", async () => {
    await treadmill({ type: "stop" });
    return "Treadmill stopped";
  });
