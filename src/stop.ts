import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";
import { stepsToday } from "./raycast/today";

export default () =>
  run("Stopping, or use the remote…", async () => {
    await treadmill({ type: "stop" });
    return `Treadmill stopped, ${stepsToday()}`;
  });
