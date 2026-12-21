import { environment } from "@raycast/api";
import { readDay, today } from "../protocol/day";

export function stepsToday(): string {
  const day = readDay(environment.supportPath);
  const steps = day?.date === today() ? day.total.steps : 0;
  return `${steps.toLocaleString()} steps today`;
}
