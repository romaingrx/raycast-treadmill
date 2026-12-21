import { environment } from "@raycast/api";
import { dayOf, readWalks, totalOn } from "../protocol/walks";

export function stepsToday(): string {
  const { steps } = totalOn(dayOf(new Date()), readWalks(environment.supportPath).walks);
  return `${steps.toLocaleString()} steps today`;
}
