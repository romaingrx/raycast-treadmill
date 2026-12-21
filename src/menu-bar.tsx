import { launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { kmh, peek } from "./helper";

export default function Command() {
  const { data, isLoading } = usePromise(peek);
  const speed = data?.reading?.speed ?? 0;
  // Nothing in the menu bar while the belt stands still.
  if (!isLoading && speed === 0) return null;

  const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });
  return (
    <MenuBarExtra icon="icon.png" title={speed ? kmh(speed) : undefined} isLoading={isLoading}>
      <MenuBarExtra.Item title="Faster" onAction={launch("faster")} />
      <MenuBarExtra.Item title="Slower" onAction={launch("slower")} />
      <MenuBarExtra.Item title="Stop" onAction={launch("stop")} />
      <MenuBarExtra.Item title="Open Treadmill" onAction={launch("treadmill")} />
    </MenuBarExtra>
  );
}
