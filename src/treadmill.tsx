import { Action, ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api";
import type { Snapshot } from "./protocol/messages";
import { stepsToday } from "./raycast/today";
import { formatSpeed, parseSpeeds, STEP } from "./raycast/speed";
import { useTreadmill } from "./raycast/use-treadmill";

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
            description={`This can take 10 seconds. ${stepsToday()}.`}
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
      <List.Section title={name} subtitle={stepsToday()}>
        <List.Item
          icon={moving ? Icon.Stop : Icon.Play}
          title={moving ? formatSpeed(speed) : "Stopped"}
          subtitle={canStart ? "Press ↵ to start" : "Press ↵ to stop"}
          accessories={statistics(snapshot)}
          actions={
            <ActionPanel>
              {canStart && <StartAction send={send} />}
              <StopAction send={send} />
              {moving && <PauseAction send={send} />}
              {moving && <StepActions send={send} />}
              {canStart && <SoundAction send={send} />}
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
  <Action title="Start" icon={Icon.Play} onAction={() => send({ type: "start" }, "Starting…")} />
);

const StopAction = ({ send }: { send: Send }) => (
  <Action
    title="Stop"
    icon={Icon.Stop}
    shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
    onAction={() => send({ type: "stop" }, "Stopping, or use the remote…")}
  />
);

const PauseAction = ({ send }: { send: Send }) => (
  <Action
    title="Pause"
    icon={Icon.Pause}
    shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
    onAction={() => send({ type: "pause" }, "Pausing, or use the remote…")}
  />
);

const SoundAction = ({ send }: { send: Send }) => (
  <Action
    title="Toggle Sound"
    icon={Icon.SpeakerOn}
    shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
    onAction={() => send({ type: "toggleSound" }, "Switching the sound…")}
  />
);

const StepActions = ({ send }: { send: Send }) => (
  <>
    <Action
      title="Faster"
      icon={Icon.ChevronUp}
      shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
      onAction={() => send({ type: "changeSpeed", delta: STEP }, "Going faster…")}
    />
    <Action
      title="Slower"
      icon={Icon.ChevronDown}
      shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
      onAction={() => send({ type: "changeSpeed", delta: -STEP }, "Slowing down…")}
    />
  </>
);

function statistics({ seconds, metres, steps, kcal }: Snapshot): List.Item.Accessory[] {
  return [
    { text: formatDuration(seconds), icon: Icon.Clock, tooltip: "Time" },
    { text: `${(metres / 1000).toFixed(2)} km`, icon: Icon.Map, tooltip: "Distance" },
    // Only some treadmills count steps.
    ...(steps > 0 ? [{ text: `${steps}`, icon: Icon.Footprints, tooltip: "Steps" }] : []),
    { text: `${kcal} kcal`, icon: Icon.Bolt, tooltip: "Energy" },
  ];
}

function presets({ range }: Snapshot): number[] {
  const { presets = "" } = getPreferenceValues<Preferences>();
  return parseSpeeds(presets).filter((speed) => speed >= range.min && speed <= range.max);
}

function formatDuration(seconds: number): string {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}
