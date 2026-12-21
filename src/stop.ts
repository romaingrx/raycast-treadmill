import { run, treadmill } from "./helper";

export default () =>
  run("Stopping the treadmill…", async () => {
    await treadmill("stop");
    return "Treadmill stopped";
  });
