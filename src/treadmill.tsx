import { useEffect, useState } from "react";
import { Action, ActionPanel, getPreferenceValues, Icon, List, showToast, Toast } from "@raycast/api";
import { kmh, State, treadmill } from "./helper";

const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");

export default function Command() {
  const [state, setState] = useState<State>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let open = true;
    (async () => {
      while (open) {
        try {
          const next = await treadmill("status");
          if (open) {
            setState(next);
            setError(undefined);
          }
        } catch (e) {
          if (open) {
            setState(undefined);
            setError((e as Error).message);
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    })();
    return () => {
      open = false;
    };
  }, []);

  async function send(line: string, title: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      setState(await treadmill(line));
      await toast.hide();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = (e as Error).message;
    }
  }

  const reading = state?.reading;
  if (!reading) {
    return (
      <List isLoading={!error}>
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Bluetooth}
          title={error ?? "Connecting to the treadmill…"}
          description={error ? "Trying again…" : "This can take 10 seconds"}
        />
      </List>
    );
  }

  const moving = reading.speed > 0;
  const { minSpeed = 1, maxSpeed = 6 } = state;
  const presets = (getPreferenceValues<Preferences>().presets ?? "")
    .split(/\s+/)
    .map((text) => Number(text.replace(",", ".")))
    .filter((speed) => speed >= minSpeed && speed <= maxSpeed);

  const toggle = moving ? (
    <Action title="Stop" icon={Icon.Stop} onAction={() => send("stop", "Stopping…")} />
  ) : (
    <Action title="Start" icon={Icon.Play} onAction={() => send("start", "Starting…")} />
  );
  const steps = moving && (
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

  return (
    <List>
      <List.Section title={state.name}>
        <List.Item
          icon={moving ? Icon.Stop : Icon.Play}
          title={moving ? kmh(reading.speed) : "Stopped"}
          subtitle={moving ? "Press ↵ to stop" : "Press ↵ to start"}
          accessories={[
            { text: duration(reading.seconds), icon: Icon.Clock, tooltip: "Time" },
            { text: `${(reading.metres / 1000).toFixed(2)} km`, icon: Icon.Map, tooltip: "Distance" },
            ...(reading.steps ? [{ text: `${reading.steps}`, icon: Icon.Footprints, tooltip: "Steps" }] : []),
            { text: `${reading.kcal} kcal`, icon: Icon.Bolt, tooltip: "Energy" },
          ]}
          actions={
            <ActionPanel>
              {toggle}
              {steps}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Presets">
        {presets.map((speed) => (
          <List.Item
            key={speed}
            icon={Icon.Gauge}
            title={kmh(speed)}
            actions={
              <ActionPanel>
                <Action
                  title={moving ? `Go to ${kmh(speed)}` : `Start at ${kmh(speed)}`}
                  icon={Icon.Gauge}
                  onAction={() => send(`${moving ? "speed" : "start"} ${speed}`, `Going to ${kmh(speed)}…`)}
                />
                {moving && toggle}
                {steps}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
