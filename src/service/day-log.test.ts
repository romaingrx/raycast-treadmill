import { mkdtempSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readDay } from "../protocol/day";
import { DayLog } from "./day-log";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync("/tmp/treadmill-");
  vi.useFakeTimers({ now: new Date(2026, 0, 31, 12) });
});
afterEach(() => void vi.useRealTimers());

const steps = () => readDay(folder)?.total.steps;

test("goes on counting after a pause, a stop and a restart of the service", () => {
  const log = new DayLog(folder);
  for (const count of [0, 400, 1000, 1000, 1500]) log.add({ steps: count });
  expect(steps()).toBe(1500);
  for (const count of [0, 0, 700]) log.add({ steps: count });
  expect(steps()).toBe(2200);
  const restarted = new DayLog(folder);
  for (const count of [700, 900]) restarted.add({ steps: count });
  expect(steps()).toBe(2400);
});

test("counts what someone walked while there was no connection", () => {
  new DayLog(folder).add({ steps: 300 });
  new DayLog(folder).add({ steps: 800 });
  expect(steps()).toBe(800);
});

test("does not take a missing count for a new session", () => {
  const log = new DayLog(folder);
  log.add({ steps: 500, metres: 300 });
  log.add({ metres: 310 });
  log.add({ steps: 510, metres: 320 });
  expect(readDay(folder)?.total).toMatchObject({ steps: 510, metres: 320 });
});

test("starts again at midnight, also in the middle of a walk", () => {
  const log = new DayLog(folder);
  log.add({ steps: 500 });
  vi.setSystemTime(new Date(2026, 1, 1, 0, 1));
  log.add({ steps: 520 });
  expect(readDay(folder)).toMatchObject({ date: "2026-02-01", total: { steps: 20 } });
});
