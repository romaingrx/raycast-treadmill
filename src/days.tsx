import { useState } from "react";
import { Action, ActionPanel, Alert, confirmAlert, environment, Icon, List } from "@raycast/api";
import { dayOf, deleteToday, readWalks, totalOn, type Walk } from "./protocol/walks";
import { statistics } from "./raycast/statistics";

const read = () => readWalks(environment.supportPath).walks;

export default function Command() {
  const [walks, setWalks] = useState(read);
  const today = dayOf(new Date());
  const newestFirst = [...new Set([today, ...walks.map(({ start }) => dayOf(start)).reverse()])];

  async function reset() {
    const confirmed = await confirmAlert({
      title: "Reset today?",
      message: "This deletes the walks of today here. What is in Apple Health stays there.",
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    deleteToday(environment.supportPath);
    setWalks(read());
  }

  return (
    <List>
      {newestFirst.map((day) => (
        <List.Item
          key={day}
          icon={Icon.Calendar}
          title={day === today ? "Today" : formatDay(day)}
          accessories={statistics(totalOn(day, walks))}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setWalks(read())} />
              <Action.CopyToClipboard title="Copy All Walks as CSV" content={toCsv(walks)} />
              {day === today && (
                <Action title="Reset Today" icon={Icon.Trash} style={Action.Style.Destructive} onAction={reset} />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

const formatDay = (day: string): string =>
  new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

const toCsv = (walks: Walk[]): string =>
  [
    "start,end,steps,metres,seconds,kcal",
    ...walks.map(({ start, end, steps, metres, seconds, kcal }) => [start, end, steps, metres, seconds, kcal].join()),
  ].join("\n");
