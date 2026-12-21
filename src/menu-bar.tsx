import { getPreferenceValues, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { stayConnected } from "./raycast/stay-connected";
import { peek } from "./raycast/treadmill";
import { stepsToday } from "./raycast/today";
import { formatSpeed } from "./raycast/speed";

export default function Command() {
  const { data, isLoading } = usePromise(refresh);
  const speed = data?.speed ?? 0;
  // Nothing in the menu bar while the belt stands still.
  if (!isLoading && speed === 0) return null;

  const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });
  return (
    <MenuBarExtra icon="icon.png" title={speed ? formatSpeed(speed) : undefined} isLoading={isLoading}>
      <MenuBarExtra.Item title={stepsToday()} />
      <MenuBarExtra.Item title="Faster" onAction={launch("faster")} />
      <MenuBarExtra.Item title="Slower" onAction={launch("slower")} />
      <MenuBarExtra.Item title="Pause" onAction={launch("pause")} />
      <MenuBarExtra.Item title="Stop" onAction={launch("stop")} />
      <MenuBarExtra.Item title="Open Treadmill" onAction={launch("treadmill")} />
    </MenuBarExtra>
  );
}

async function refresh() {
  if (getPreferenceValues<Preferences.MenuBar>().keepConnected) await stayConnected();
  return peek();
}
