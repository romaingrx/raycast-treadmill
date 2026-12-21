import { Action, ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api";
import { Snapshot } from "./lib/client";
import { formatSpeed, parseSpeeds } from "./lib/speed";
import { useTreadmill } from "./lib/use-treadmill";

type Send = ReturnType<typeof useTreadmill>["send"];

export default function Command() {
  const { connection, busy, send } = useTreadmill();
  const stopOnly = (
    <ActionPanel>
      <StopAction send={send} />
    </ActionPanel>
  );
  switch (connection.status) {
    case "connecting":
      return (
        <List isLoading>
          <List.EmptyView
            icon={Icon.Bluetooth}
            title="Connecting to the treadmill…"
            description="This can take 10 seconds"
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
            description="Trying again…"
            actions={stopOnly}
          />
        </List>
      );
    case "connected":
      return <Controls snapshot={connection.snapshot} busy={busy} send={send} />;
  }
}

function Controls({ snapshot, busy, send }: { snapshot: Snapshot; busy: boolean; send: Send }) {
  const { name, reading } = snapshot;
  const moving = reading.speed > 0;
  // While a start or a stop is under way, Enter must never start the belt.
  const canStart = !moving && !busy;
  return (
    <List>
      <List.Section title={name}>
        <List.Item
          icon={moving ? Icon.Stop : Icon.Play}
          title={moving ? formatSpeed(reading.speed) : "Stopped"}
          subtitle={canStart ? "Press ↵ to start" : "Press ↵ to stop"}
          accessories={statistics(reading)}
          actions={
            <ActionPanel>
              {canStart && <StartAction send={send} />}
              <StopAction send={send} />
              {moving && <StepActions send={send} />}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Presets">
        {presets(snapshot).map((speed) => (
          <List.Item
            key={speed}
            icon={Icon.Gauge}
            title={formatSpeed(speed)}
            actions={
              <ActionPanel>
                {(moving || canStart) && (
                  <Action
                    title={`${moving ? "Go to" : "Start at"} ${formatSpeed(speed)}`}
                    icon={Icon.Gauge}
                    onAction={() =>
                      send(moving ? `speed ${speed}` : `start ${speed}`, `Going to ${formatSpeed(speed)}…`)
                    }
                  />
                )}
                <StopAction send={send} />
                {moving && <StepActions send={send} />}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

const StartAction = ({ send }: { send: Send }) => (
  <Action title="Start" icon={Icon.Play} onAction={() => send("start", "Starting…")} />
);

const StopAction = ({ send }: { send: Send }) => (
  <Action
    title="Stop"
    icon={Icon.Stop}
    shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
    onAction={() => send("stop", "Stopping…")}
  />
);

const StepActions = ({ send }: { send: Send }) => (
  <>
    <Action
      title="Faster"
      icon={Icon.ChevronUp}
      shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
      onAction={() => send("faster", "Going faster…")}
    />
    <Action
      title="Slower"
      icon={Icon.ChevronDown}
      shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
      onAction={() => send("slower", "Slowing down…")}
    />
  </>
);

function statistics({ seconds, metres, steps, kcal }: Snapshot["reading"]): List.Item.Accessory[] {
  return [
    { text: formatDuration(seconds), icon: Icon.Clock, tooltip: "Time" },
    { text: `${(metres / 1000).toFixed(2)} km`, icon: Icon.Map, tooltip: "Distance" },
    // Only some treadmills count steps.
    ...(steps > 0 ? [{ text: `${steps}`, icon: Icon.Footprints, tooltip: "Steps" }] : []),
    { text: `${kcal} kcal`, icon: Icon.Bolt, tooltip: "Energy" },
  ];
}

function presets({ minSpeed, maxSpeed }: Snapshot): number[] {
  const { presets = "" } = getPreferenceValues<Preferences>();
  return parseSpeeds(presets).filter((speed) => speed >= minSpeed && speed <= maxSpeed);
}

function formatDuration(seconds: number): string {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}
