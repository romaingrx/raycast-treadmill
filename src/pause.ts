import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";
import { stepsToday } from "./raycast/today";

export default () =>
  run("Pausing, or use the remote…", async () => {
    await treadmill({ type: "pause" });
    return `Treadmill paused, ${stepsToday()}`;
  });
