// KingSmith's own settings channel. It is not public: the frames come from
// https://github.com/mcdax/walkingpad-controller/blob/main/docs/ftms-protocol-reference.md
import type { GattDevice } from "../bluetooth/gatt";
import { waitUntil } from "../wait";

export const SETTINGS_SERVICE = "24e2521cf63b48ed85bec5330a00fdf7";
export const SETTINGS_NOTIFY = "24e2521cf63b48ed85bec5330b00fdf7";
export const SETTINGS_WRITE = "24e2521cf63b48ed85bec5330d00fdf7";

const REPLY_MS = 3000;
/** A property with several switches in it. Only the sound bit is understood. */
const SWITCHES = 8;
const SOUND_BIT = 0x02;
/** The extra zero is KingSmith's: the length does not count it. */
const GET_PROPERTIES = Uint8Array.of(0x72, 0x00, 0x00, 0x00, 0x72);

const sum = (bytes: Uint8Array): number => bytes.reduce((total, byte) => (total + byte) & 0xff, 0);
const view = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function frame(command: number, flags: number, payload: Uint8Array): Uint8Array {
  const body = Uint8Array.of(command, flags, payload.length, ...payload);
  return Uint8Array.of(...body, sum(body));
}

/** The pad ignores its settings channel until it gets this. The key is the end of its Bluetooth name. */
export function unlockFrame(name: string, nonce: number): Uint8Array {
  const payload = new Uint8Array(5);
  payload[0] = nonce;
  const key = view(new TextEncoder().encode(name.slice(-4))).getUint32(0, true);
  view(payload).setUint32(1, key + nonce, true);
  return frame(0x71, 0x00, payload);
}

export const setSwitchesFrame = (value: number): Uint8Array =>
  frame(0x72, 0x01, Uint8Array.of(SWITCHES, value & 0xff, value >> 8));

export function parseSwitches(reply: Uint8Array): number {
  const intact = reply.length === (reply[2] ?? 0) + 4 && sum(reply.subarray(0, -1)) === reply.at(-1);
  if (intact) {
    const data = view(reply);
    for (let at = 3; at + 4 < reply.length; at += 4) {
      if (data.getUint16(at, true) === SWITCHES) return data.getUint16(at + 2, true);
    }
  }
  throw new Error("The treadmill did not tell its settings");
}

/**
 * Switches the beeps on or off, and returns whether they are on now. From here
 * until it is disconnected, the pad sends no data while its belt stands still.
 */
export async function toggleSound(device: GattDevice, name: string): Promise<boolean> {
  let isReply: (frame: Uint8Array) => boolean = () => false;
  let received: Uint8Array | undefined;
  await device.subscribe(SETTINGS_SERVICE, SETTINGS_NOTIFY, (data) => {
    const frame = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
    if (isReply(frame)) received = frame; // The pad also sends frames of its own accord.
  });

  async function exchange(request: Uint8Array): Promise<Uint8Array> {
    const [command = 0, flags = 0] = request;
    isReply = (frame) => frame[0] === command && frame[1] === (flags | 0x80);
    received = undefined;
    await device.write(SETTINGS_SERVICE, SETTINGS_WRITE, request);
    if (!(await waitUntil(() => received !== undefined, REPLY_MS)) || !received)
      throw new Error("The treadmill did not answer");
    return received;
  }

  await exchange(unlockFrame(name, Math.floor(Math.random() * 255)));
  const switches = parseSwitches(await exchange(GET_PROPERTIES)) ^ SOUND_BIT;
  await exchange(setSwitchesFrame(switches)).catch(() => {}); // Answers get lost: what it says next counts.
  if (parseSwitches(await exchange(GET_PROPERTIES)) !== switches)
    throw new Error("The treadmill kept its sound as it was");
  return (switches & SOUND_BIT) !== 0;
}
