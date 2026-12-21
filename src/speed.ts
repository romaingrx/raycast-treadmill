import { LaunchProps } from "@raycast/api";
import { kmh, parseSpeed, run, treadmill } from "./helper";

export default (props: LaunchProps<{ arguments: Arguments.Speed }>) =>
  run("Changing speed…", async () => {
    const state = await treadmill(`speed ${parseSpeed(props.arguments.speed)}`);
    return `Treadmill at ${kmh(state.target ?? 0)}`;
  });
