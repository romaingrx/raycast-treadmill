import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";

export default () =>
  run("Stopping the treadmill…", async () => {
    await treadmill({ type: "stop" });
    return "Treadmill stopped";
  });
