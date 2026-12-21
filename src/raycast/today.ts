import { environment } from "@raycast/api";
import type { Counts } from "../protocol/messages";
import { dayOf, readWalks, totalOn } from "../protocol/walks";

export const today = (): Counts => totalOn(dayOf(new Date()), readWalks(environment.supportPath).walks);

export const stepsToday = (): string => `${today().steps.toLocaleString()} steps today`;
