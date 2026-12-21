import { useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { dayOf, deleteToday, readWalks, totalOn, type Walk } from "./protocol/walks";
import { formatDistance, statistics } from "./raycast/statistics";
import { weekChart } from "./raycast/week-chart";

const DEFAULT_GOAL = 10_000;

const read = () => ({ walks: readWalks(environment.supportPath).walks, today: dayOf(new Date()) });

export default function Command() {
  const [{ walks, today }, setHistory] = useState(read);
  const newestFirst = [...new Set([today, ...walks.map(({ start }) => dayOf(start)).reverse()])];

  async function reset() {
    const confirmed = await confirmAlert({
      title: "Reset today?",
      message: "This deletes the walks of today here. What is in Apple Health stays there.",
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    deleteToday(environment.supportPath);
    setHistory(read());
  }

  return (
    <List isShowingDetail searchBarPlaceholder="Search days">
      {newestFirst.map((day) => (
        <List.Item
          key={day}
          icon={Icon.Calendar}
          title={day === today ? "Today" : formatDay(day, { weekday: "short", day: "numeric", month: "short" })}
          keywords={[day, formatDay(day, { weekday: "long" }), formatDay(day, { month: "long" })]}
          accessories={[{ text: totalOn(day, walks).steps.toLocaleString() }]}
          detail={<DayDetail day={day} walks={walks} />}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => setHistory(read())}
              />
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

function DayDetail({ day, walks }: { day: string; walks: Walk[] }) {
  const goal = Number(getPreferenceValues<Preferences.History>().goal) || DEFAULT_GOAL;
  const week = weekUntil(day).map((date) => ({
    label: formatDay(date, { weekday: "short" }),
    steps: totalOn(date, walks).steps,
  }));
  const chart = Buffer.from(weekChart(week, goal, environment.appearance)).toString("base64");
  const { Metadata } = List.Item.Detail;
  return (
    <List.Item.Detail
      markdown={`![Steps per day](data:image/svg+xml;base64,${chart})`}
      metadata={
        <Metadata>
          {statistics(totalOn(day, walks)).map(({ tooltip, text, icon }) => (
            <Metadata.Label key={tooltip} title={tooltip} text={text} icon={icon} />
          ))}
          <Metadata.Separator />
          {walks
            .filter(({ start }) => dayOf(start) === day)
            .map(({ start, end, steps, metres }) => (
              <Metadata.Label
                key={start}
                title={`${formatTime(start)} – ${formatTime(end)}`}
                text={`${steps.toLocaleString()} steps, ${formatDistance(metres)}`}
              />
            ))}
        </Metadata>
      }
    />
  );
}

/** Noon, so that a change to summer time does not move it to another day. */
const noon = (day: string): Date => new Date(`${day}T12:00`);

const formatDay = (day: string, format: Intl.DateTimeFormatOptions): string =>
  noon(day).toLocaleDateString(undefined, format);

const formatTime = (time: string): string =>
  new Date(time).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** Seven days, up to and with this one. */
function weekUntil(day: string): string[] {
  return [6, 5, 4, 3, 2, 1, 0].map((daysBefore) => {
    const date = noon(day);
    date.setDate(date.getDate() - daysBefore);
    return dayOf(date);
  });
}

const toCsv = (walks: Walk[]): string =>
  [
    "start,end,steps,meters,seconds,kcal",
    ...walks.map(({ start, end, steps, metres, seconds, kcal }) => [start, end, steps, metres, seconds, kcal].join()),
  ].join("\n");
