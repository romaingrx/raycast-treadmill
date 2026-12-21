import { expect, test } from "vitest";
import { parseSteps } from "./kingsmith";
import { parseSwitches, setSwitchesFrame, unlockFrame } from "./kingsmith-sound";

const packet = (...bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer);

test("reads the steps at the end of a KingSmith packet", () => {
  const data = packet(0x84, 0x24, 0xfa, 0, 0x70, 0x11, 0x01, 42, 0, 0, 0, 0, 0x58, 0x02, 0xe8, 0x03, 0);
  expect(parseSteps(data)).toBe(1000);
});

test("finds no steps in a standard packet", () => {
  expect(parseSteps(packet(0x04, 0x00, 0xfa, 0, 0x70, 0x11, 0x01))).toBeUndefined();
});

test("builds the frames recorded from the KingSmith app", () => {
  expect([...unlockFrame("KS-AP-RQ3", 0x87)].slice(0, 8)).toEqual([0x71, 0, 5, 0x87, 0xb4, 0x52, 0x51, 0x33]);
  expect([...setSwitchesFrame(1)]).toEqual([0x72, 1, 3, 8, 1, 0, 0x7f]);
});

test("does not trust a damaged settings frame", () => {
  expect(() => parseSwitches(Uint8Array.of(0x72, 0x80, 4, 8, 0, 3, 0, 0))).toThrow();
});
