import { LaunchProps } from "@raycast/api";
import { kmh, parseSpeed, run, treadmill } from "./helper";

export default (props: LaunchProps<{ arguments: Arguments.Start }>) =>
  run("Starting the treadmill…", async () => {
    const { speed } = props.arguments;
    const state = await treadmill(speed ? `start ${parseSpeed(speed)}` : "start");
    return `Treadmill started${speed && state.target ? `, going to ${kmh(state.target)}` : ""}`;
  });
