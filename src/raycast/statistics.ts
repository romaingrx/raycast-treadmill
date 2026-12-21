import { Icon } from "@raycast/api";
import type { Counts } from "../protocol/messages";

export interface Statistic {
  text: string;
  icon: Icon;
  /** What it is. Also what Raycast calls it on the accessory of a list item. */
  tooltip: string;
}

export function statistics({ seconds, metres, steps, kcal }: Counts): Statistic[] {
  return [
    { text: formatDuration(seconds), icon: Icon.Clock, tooltip: "Time" },
    { text: formatDistance(metres), icon: Icon.Map, tooltip: "Distance" },
    // Only some treadmills count steps.
    ...(steps > 0 ? [{ text: steps.toLocaleString(), icon: Icon.Footprints, tooltip: "Steps" }] : []),
    { text: `${kcal} kcal`, icon: Icon.Bolt, tooltip: "Energy" },
  ];
}

export const formatDistance = (metres: number): string => `${(metres / 1000).toFixed(2)} km`;

function formatDuration(seconds: number): string {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}
