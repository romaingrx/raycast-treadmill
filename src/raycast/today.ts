import { environment } from "@raycast/api";
import { readDays, today } from "../protocol/days";

export function stepsToday(): string {
  const steps = readDays(environment.supportPath).totals[today()]?.steps ?? 0;
  return `${steps.toLocaleString()} steps today`;
}
