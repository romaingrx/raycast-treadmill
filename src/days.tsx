import { useState } from "react";
import { Action, ActionPanel, Alert, confirmAlert, environment, Icon, List } from "@raycast/api";
import { NOTHING, readDays, resetToday, today } from "./protocol/days";
import { statistics } from "./raycast/statistics";

const read = () => Object.entries({ [today()]: NOTHING, ...readDays(environment.supportPath).totals });

export default function Command() {
  const [days, setDays] = useState(read);

  async function reset() {
    const confirmed = await confirmAlert({
      title: "Reset today?",
      message: "The steps, distance, time and energy of today go back to zero.",
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    resetToday(environment.supportPath);
    setDays(read());
  }

  const newestFirst = days.toSorted(([a], [b]) => b.localeCompare(a));
  return (
    <List>
      {newestFirst.map(([date, total]) => (
        <List.Item
          key={date}
          icon={Icon.Calendar}
          title={date === today() ? "Today" : formatDate(date)}
          accessories={statistics(total)}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setDays(read())} />
              {date === today() && (
                <Action title="Reset Today" icon={Icon.Trash} style={Action.Style.Destructive} onAction={reset} />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

const formatDate = (date: string): string =>
  new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
