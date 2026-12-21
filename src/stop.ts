import { treadmill } from "./lib/client";
import { run } from "./lib/run";

export default () =>
  run("Stopping the treadmill…", async () => {
    await treadmill({ type: "stop" });
    return "Treadmill stopped";
  });
