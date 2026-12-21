import { Action, ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api";
import { ACTIONS } from "./actions";
import type { Snapshot } from "./protocol/messages";
import type { BeltState } from "./raycast/action";
import { statistics } from "./raycast/statistics";
import { stepsToday, today } from "./raycast/today";
import { formatSpeed, parseSpeeds } from "./raycast/speed";
import { useTreadmill } from "./raycast/use-treadmill";
import { WAKE_HINT } from "./raycast/wake-hint";

type Send = ReturnType<typeof useTreadmill>["send"];

export default function Command() {
  const { connection, busy, send } = useTreadmill();
  const stopOnly = (
    <ActionPanel>
      <BeltActions belt={{ moving: false, canStart: false }} send={send} />
    </ActionPanel>
  );
  switch (connection.status) {
    case "connecting":
      return (
        <List isLoading>
          <List.EmptyView
            icon={Icon.Bluetooth}
            title="Connecting to the treadmill…"
            description={`${WAKE_HINT} This connects once it is awake. ${stepsToday()}.`}
            actions={stopOnly}
          />
        </List>
      );
    case "failed":
      return (
        <List>
          <List.EmptyView
            icon={Icon.Warning}
            title={connection.message}
            description={`Trying again… ${stepsToday()}.`}
            actions={stopOnly}
          />
        </List>
      );
    case "connected":
      return <Controls snapshot={connection.snapshot} busy={busy} send={send} />;
  }
}

function Controls({ snapshot, busy, send }: { snapshot: Snapshot; busy: boolean; send: Send }) {
  const { name, speed } = snapshot;
  const moving = speed > 0;
  // While a start or a stop is under way, Enter must never start the belt.
  const canStart = !moving && !busy;
  return (
    <List>
      <List.Section title={name} subtitle="Today">
        <List.Item
          icon={moving ? Icon.Stop : Icon.Play}
          title={moving ? formatSpeed(speed) : "Stopped"}
          subtitle={canStart ? "Press ↵ to start" : "Press ↵ to stop"}
          accessories={statistics(today())}
          actions={
            <ActionPanel>
              <BeltActions belt={{ moving, canStart }} send={send} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Presets">
        {presets(snapshot).map((preset) => (
          <List.Item
            key={preset}
            icon={Icon.Gauge}
            title={formatSpeed(preset)}
            actions={
              <ActionPanel>
                {(moving || canStart) && (
                  <Action
                    title={`${moving ? "Go to" : "Start at"} ${formatSpeed(preset)}`}
                    icon={Icon.Gauge}
                    onAction={() =>
                      send({ type: moving ? "setSpeed" : "start", speed: preset }, `Going to ${formatSpeed(preset)}…`)
                    }
                  />
                )}
                <BeltActions belt={{ moving, canStart: false }} send={send} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

/** Everything that someone can do with the belt now. */
const BeltActions = ({ belt, send }: { belt: BeltState; send: Send }) => (
  <>
    {ACTIONS.filter(({ isAvailable }) => isAvailable(belt)).map(
      ({ command, title, icon, shortcut, request, progress }) => (
        <Action key={command} title={title} icon={icon} shortcut={shortcut} onAction={() => send(request, progress)} />
      ),
    )}
  </>
);

function presets({ range }: Snapshot): number[] {
  const { presets = "" } = getPreferenceValues<Preferences>();
  return parseSpeeds(presets).filter((speed) => speed >= range.min && speed <= range.max);
}
