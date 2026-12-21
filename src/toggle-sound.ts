import { treadmill } from "./lib/client";
import { run } from "./lib/run";

export default () =>
  run("Switching the sound…", async () => {
    const { sound } = await treadmill({ type: "toggleSound" });
    return `Treadmill sound ${sound ? "on" : "off"}`;
  });
