import { treadmill } from "./raycast/treadmill";
import { run } from "./raycast/run";

export default () =>
  run("Switching the sound…", async () => {
    const { sound } = await treadmill({ type: "toggleSound" });
    return `Treadmill sound ${sound ? "on" : "off"}`;
  });
