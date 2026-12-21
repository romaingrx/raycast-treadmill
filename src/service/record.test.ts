import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { dayOf, deleteToday, readWalks, totalOn } from "../protocol/walks";
import type { Counts } from "../protocol/messages";
import { sendWalks } from "./health";
import { record } from "./record";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync("/tmp/treadmill-");
  vi.useFakeTimers({ now: new Date(2026, 0, 31, 12) });
});
afterEach(() => void vi.useRealTimers());

/** One reading each second. */
const count = (...counts: Partial<Counts>[]) =>
  counts.forEach((reading) => {
    vi.advanceTimersByTime(1000);
    record(folder, reading);
  });
const walks = () => readWalks(folder).walks;
const total = (day = dayOf(new Date())) => totalOn(day, walks());

test("goes on counting after a pause and a stop", () => {
  count({ steps: 0 }, { steps: 1000 }, { steps: 1000 }, { steps: 1500 });
  expect(total().steps).toBe(1500);
  count({ steps: 0 }, { steps: 0 }, { steps: 700 });
  expect(total().steps).toBe(2200);
});

test("does not take a missing count for a new session", () => {
  count({ steps: 500, metres: 300 }, { metres: 310 }, { steps: 510, metres: 320 });
  expect(total()).toMatchObject({ steps: 510, metres: 320 });
});

test("a long break starts a new walk, a short one does not", () => {
  count({ steps: 10, seconds: 10 });
  vi.advanceTimersByTime(30_000);
  count({ steps: 20, seconds: 20 });
  expect(walks()).toHaveLength(1);
  vi.advanceTimersByTime(90_000);
  count({ steps: 30, seconds: 30 });
  expect(walks()).toMatchObject([{ steps: 20 }, { steps: 10, seconds: 10 }]);
});

test("starts a new day at midnight, also in the middle of a walk", () => {
  vi.setSystemTime(new Date(2026, 0, 31, 23, 59, 50));
  count({ steps: 500 });
  vi.advanceTimersByTime(20_000);
  count({ steps: 520 });
  expect(total("2026-01-31").steps).toBe(500);
  expect(total("2026-02-01").steps).toBe(20);
});

test("counts from zero after a reset in the middle of a walk", () => {
  count({ steps: 500 });
  deleteToday(folder);
  expect(total().steps).toBe(0);
  count({ steps: 530 });
  expect(total().steps).toBe(30);
});

test("sends each finished walk to the iPhone once, and only when asked to", () => {
  const healthFolder = join(folder, "health");
  count({ metres: 0, seconds: 0 }, { metres: 1200, seconds: 900, kcal: 60, steps: 1800 });
  vi.advanceTimersByTime(90_000);
  sendWalks(folder, healthFolder);
  expect(walks()).toMatchObject([{ sent: false }]);

  mkdirSync(healthFolder);
  count({ metres: 1210, seconds: 905, kcal: 60, steps: 1810 });
  sendWalks(folder, healthFolder);
  sendWalks(folder, healthFolder);
  const files = readdirSync(healthFolder);
  expect(files).toHaveLength(1); // The second walk still goes on.
  expect(JSON.parse(readFileSync(join(healthFolder, files[0] ?? ""), "utf8"))).toMatchObject({
    minutes: 15,
    km: 1.2,
    kcal: 60,
    steps: 1800,
  });
  vi.advanceTimersByTime(90_000);
  sendWalks(folder, healthFolder);
  expect(readdirSync(healthFolder)).toHaveLength(2);
});
