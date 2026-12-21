import { mkdtempSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readDays, resetToday } from "../protocol/days";
import type { Counts } from "../protocol/messages";
import { record } from "./record";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync("/tmp/treadmill-");
  vi.useFakeTimers({ now: new Date(2026, 0, 31, 12) });
});
afterEach(() => void vi.useRealTimers());

const add = (...counts: Partial<Counts>[]) => counts.forEach((count) => record(folder, count));
const total = (date = "2026-01-31") => readDays(folder).totals[date];

test("goes on counting after a pause and a stop", () => {
  add({ steps: 0 }, { steps: 1000 }, { steps: 1000 }, { steps: 1500 });
  expect(total()?.steps).toBe(1500);
  add({ steps: 0 }, { steps: 0 }, { steps: 700 });
  expect(total()?.steps).toBe(2200);
});

test("does not take a missing count for a new session", () => {
  add({ steps: 500, metres: 300 }, { metres: 310 }, { steps: 510, metres: 320 });
  expect(total()).toMatchObject({ steps: 510, metres: 320 });
});

test("starts a new day at midnight, also in the middle of a walk", () => {
  add({ steps: 500 });
  vi.setSystemTime(new Date(2026, 1, 1, 0, 1));
  add({ steps: 520 });
  expect(total()?.steps).toBe(500);
  expect(total("2026-02-01")?.steps).toBe(20);
});

test("counts from zero after a reset in the middle of a walk", () => {
  add({ steps: 500 });
  resetToday(folder);
  expect(total()?.steps).toBe(0);
  add({ steps: 530 });
  expect(total()?.steps).toBe(30);
});
