import type { Snapshot } from "../protocol/messages";

/** How much one press of faster or slower changes, in km/h. */
export const STEP = 0.5;

/** Reads a speed that a person typed, with a point or a comma. */
export function parseSpeed(text: string): number {
  const speed = toSpeed(text);
  if (speed === undefined) throw new Error("Give the speed as a number, such as 3.5");
  return speed;
}

/** Reads a list such as "2 3.5 5", and skips what is not a speed. */
export const parseSpeeds = (text: string): number[] =>
  text
    .split(/\s+/)
    .map(toSpeed)
    .filter((speed) => speed !== undefined);

function toSpeed(text: string): number | undefined {
  const speed = Number(text.trim().replace(",", "."));
  return Number.isFinite(speed) && speed > 0 ? speed : undefined;
}

export const formatSpeed = (speed: number): string => `${speed.toFixed(1)} km/h`;

export const describeSpeed = ({ target, speed }: Snapshot): string => `Treadmill at ${formatSpeed(target ?? speed)}`;
