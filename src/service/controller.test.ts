import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CH, FTMS_SERVICE, OP } from "ftms-treadmill/protocol";
import { SimulatorAdapter } from "ftms-treadmill/sim";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Controller } from "./controller";
import type { AnyUuid, GattAdapter, GattDevice } from "./bluetooth/gatt";
import { SavedPause } from "./paused";
import { SETTINGS_SERVICE, unlockFrame } from "./kingsmith/sound";

vi.mock("node:timers/promises", () => ({
  setTimeout: (ms: number) => new Promise((resolve) => globalThis.setTimeout(resolve, ms)),
}));

const NAME = "KS-AP-ZF3";
const COUNTDOWN_MS = 3000;
const REFUSED = 4;

type Listener = (data: DataView) => void;

interface Quirks {
  losesReplies?: boolean;
  /** Does not say when someone uses the remote. */
  hidesStatus?: boolean;
  /** How long a search takes that finds nothing. */
  hidesAfterMs?: number;
  /** Says yes to a start, but does not move. */
  staysStill?: boolean;
  /** How many times connecting fails, after the first time. */
  failedReconnects?: number;
  /** How many connections never send any data. */
  deafConnections?: number;
}

const toDataView = (...bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer);

function standard(uuid: AnyUuid): number {
  if (typeof uuid === "string") throw new Error(`Unexpected characteristic ${uuid}`);
  return uuid;
}

/**
 * The library's simulator, with the manners of a WalkingPad: it refuses to stop
 * and to pause during the countdown, and to stop while the belt moves. It drops
 * the connection when it gets a speed while the belt stands.
 */
class WalkingPad implements GattAdapter {
  readonly kind = "walkingpad";
  name: string | undefined;
  readonly searches: (string | undefined)[] = [];
  connections = 0;
  pauses = 0;
  speed = 0;
  switches = 0x0f;
  loseLink = () => {};
  /** What someone does with the remote. */
  remote: (...bytes: number[]) => Promise<void> = async () => {};
  private startedAt = -Infinity;
  private readonly simulator = new SimulatorAdapter({
    countdownMs: COUNTDOWN_MS,
    notifyMs: 100,
    speedRange: [1, 6, 0.1],
  });

  constructor(private readonly quirks: Quirks = {}) {}

  availability = () => this.simulator.availability();

  async requestDevice(): Promise<GattDevice> {
    this.searches.push(this.name);
    if (this.connections > 0 && this.quirks.hidesAfterMs) {
      await new Promise((resolve) => setTimeout(resolve, this.quirks.hidesAfterMs));
      throw new Error("No treadmill found");
    }
    const deaf = ++this.connections <= (this.quirks.deafConnections ?? 0);
    const device = await this.simulator.requestDevice();
    const settings = new SettingsChannel(this);
    this.loseLink = () => device.disconnect();
    this.remote = (...bytes) => device.write(FTMS_SERVICE, CH.control, Uint8Array.from(bytes));
    let reply: Listener = () => {};

    const listener = (characteristic: AnyUuid, callback: Listener): Listener => {
      if (characteristic === CH.control) return (reply = this.quirks.losesReplies ? () => {} : callback);
      if (characteristic !== CH.treadmillData) return this.quirks.hidesStatus ? () => {} : callback;
      return (data) => {
        this.speed = data.getUint16(2, true) / 100;
        const silent = deaf || (settings.unlocked && this.speed === 0);
        if (!silent) callback(data);
      };
    };

    return {
      name: NAME,
      get connected() {
        return device.connected;
      },
      connect: async () => {
        const failures = this.quirks.failedReconnects ?? 0;
        if (this.connections > 1 && this.connections <= 1 + failures) throw new Error("connection canceled!");
        await device.connect();
      },
      disconnect: () => device.disconnect(),
      onDisconnected: (callback) => device.onDisconnected(callback),
      read: (service, characteristic) => device.read(standard(service), standard(characteristic)),
      subscribe: async (service, characteristic, callback) => {
        if (service === SETTINGS_SERVICE) settings.notify = callback;
        else await device.subscribe(standard(service), standard(characteristic), listener(characteristic, callback));
      },
      write: async (service, characteristic, data) => {
        if (service === SETTINGS_SERVICE) settings.receive(data);
        else if (data[0] === OP.SET_SPEED && this.speed === 0) device.disconnect();
        else if (this.refuses(data)) reply(toDataView(OP.RESPONSE, OP.STOP_PAUSE, REFUSED));
        else if (data[0] === OP.START && this.quirks.staysStill) reply(toDataView(OP.RESPONSE, OP.START, 1));
        else await device.write(FTMS_SERVICE, standard(characteristic), data);
      },
    };
  }

  /** A stop that it accepts. */
  end(): void {}

  private refuses([op, parameter]: Uint8Array): boolean {
    if (op === OP.START) this.startedAt = performance.now();
    if (op !== OP.STOP_PAUSE) return false;
    if (parameter === 2) this.pauses++;
    const countingDown = performance.now() - this.startedAt < COUNTDOWN_MS;
    const refused = countingDown || (parameter === 1 && this.speed > 0);
    if (parameter === 1 && !refused) this.end();
    return refused;
  }
}

class SettingsChannel {
  unlocked = false;
  notify: Listener = () => {};

  constructor(private readonly pad: { switches: number }) {}

  receive(request: Uint8Array): void {
    const [command = 0, flags = 0, , first = 0, second = 0] = request;
    if (command === 0x71) this.unlocked = String(request) === String(unlockFrame(NAME, first));
    if (!this.unlocked) return;
    if (command === 0x72 && flags === 1) this.pad.switches = second;
    const payload = command === 0x72 && flags === 0 ? [1, 0, 0, 0, 8, 0, this.pad.switches, 0] : [];
    const body = [command, flags | 0x80, payload.length, ...payload];
    const reply = toDataView(...body, body.reduce((total, byte) => total + byte) & 0xff);
    setTimeout(() => {
      this.notify(reply);
      if (flags === 1) this.notify(toDataView(0x72, 0x50, 3, 8, this.pad.switches, 0, 0));
    }, 100);
  }
}

let folder: string;
let lastPause: SavedPause;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 0, 5, 9) });
  folder = mkdtempSync(join(tmpdir(), "treadmill-"));
  lastPause = new SavedPause(folder);
});
afterEach(() => void vi.useRealTimers());

const elapse = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Lets the time run until the promise settles, and returns how it did. */
async function settle<T>(promise: Promise<T>): Promise<PromiseSettledResult<T>> {
  let result: PromiseSettledResult<T> | undefined;
  void Promise.allSettled([promise]).then(([settled]) => (result = settled));
  while (!result) await elapse(50);
  return result;
}

async function walking(speed: number, quirks?: Quirks) {
  const pad = new WalkingPad(quirks);
  const controller = new Controller(pad, lastPause);
  await settle(controller.handle({ type: "start", speed }));
  await elapse(15_000);
  expect(pad.speed).toBe(speed);
  return { pad, controller };
}

test("starts slowly, then goes to the speed", async () => {
  const pad = new WalkingPad();
  const controller = new Controller(pad, lastPause);
  const started = await settle(controller.handle({ type: "start", speed: 4 }));
  expect(started).toMatchObject({ status: "fulfilled", value: { target: 4 } });
  expect(pad.speed).toBeLessThanOrEqual(1);
  await elapse(15_000);
  expect(pad.speed).toBe(4);
});

test("starts at the lowest speed when given none, not at the last one", async () => {
  const { pad, controller } = await walking(5);
  await settle(controller.handle({ type: "stop" }));
  await settle(controller.handle({ type: "start" }));
  await elapse(15_000);
  expect(pad.speed).toBe(1);
});

test("a stop brings a moving belt to a standstill", async () => {
  const { pad, controller } = await walking(5);
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({ value: { speed: 0 } });
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test.each([0, 500, 1500, 2900])("a stop %i ms into the start holds", async (delay) => {
  const pad = new WalkingPad();
  const controller = new Controller(pad, lastPause);
  await settle(controller.handle({ type: "status" }));
  const start = Promise.allSettled([controller.handle({ type: "start", speed: 4 })]);
  await elapse(delay);
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({ status: "fulfilled" });
  await elapse(10_000);
  expect(pad.speed).toBe(0);
  expect(await start).toMatchObject([{ status: "rejected" }]);
});

test("pressing stop again neither delays it nor connects again", async () => {
  const { pad, controller } = await walking(3);
  await settle(controller.disconnect());
  const began = performance.now();
  const presses = [];
  for (let press = 0; press < 5; press++) {
    presses.push(controller.handle({ type: "stop" }));
    await elapse(200);
  }
  expect(await settle(Promise.all(presses))).toMatchObject({ status: "fulfilled" });
  expect(performance.now() - began).toBeLessThan(6000);
  expect(pad.speed).toBe(0);
  expect(pad.connections).toBe(2);
});

test("a stop works when the replies get lost", async () => {
  const { pad, controller } = await walking(3, { losesReplies: true });
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({ status: "fulfilled" });
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test("nothing starts the belt while it stops", async () => {
  const { pad, controller } = await walking(3);
  const stop = controller.handle({ type: "stop" });
  await elapse(100);
  expect(await settle(controller.handle({ type: "start" }))).toMatchObject({ status: "rejected" });
  expect(await settle(controller.handle({ type: "setSpeed", speed: 5 }))).toMatchObject({ status: "rejected" });
  await settle(stop);
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test("a speed never starts a belt that stands", async () => {
  const pad = new WalkingPad();
  const controller = new Controller(pad, lastPause);
  expect(await settle(controller.handle({ type: "setSpeed", speed: 3 }))).toMatchObject({ status: "rejected" });
  expect(await settle(controller.handle({ type: "changeSpeed", delta: 0.5 }))).toMatchObject({ status: "rejected" });
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test("quick steps add up, to the top speed at most", async () => {
  const { pad, controller } = await walking(5);
  await settle(Promise.all([1, 2, 3].map(() => controller.handle({ type: "changeSpeed", delta: 0.5 }))));
  await elapse(10_000);
  expect(pad.speed).toBe(6);
  expect(await settle(controller.handle({ type: "setSpeed", speed: 9 }))).toMatchObject({ status: "rejected" });
});

test("a stop connects again when the connection gets lost", async () => {
  const { pad, controller } = await walking(5);
  const stop = controller.handle({ type: "stop" });
  await elapse(100);
  const lost = controller.disconnect();
  expect(await settle(stop)).toMatchObject({ status: "fulfilled" });
  await lost;
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test("connects again when the treadmill sends nothing", async () => {
  const pad = new WalkingPad({ deafConnections: 1 });
  expect(await settle(new Controller(pad, lastPause).handle({ type: "status" }))).toMatchObject({
    value: { speed: 0 },
  });
  expect(pad.connections).toBe(2);
});

test("switches the sound off and on, and leaves the other switches alone", async () => {
  const pad = new WalkingPad();
  const controller = new Controller(pad, lastPause);
  expect(await settle(controller.handle({ type: "toggleSound" }))).toMatchObject({ value: { sound: false } });
  expect(pad.switches).toBe(0x0d);
  expect(await settle(controller.handle({ type: "toggleSound" }))).toMatchObject({ value: { sound: true } });
  expect(pad.switches).toBe(0x0f);
  // Works as before afterwards, although the pad sent no data for a while.
  expect(await settle(controller.handle({ type: "start" }))).toMatchObject({ status: "fulfilled" });
});

test("does not switch the sound while the belt moves, nor start it meanwhile", async () => {
  const { pad, controller } = await walking(2);
  expect(await settle(controller.handle({ type: "toggleSound" }))).toMatchObject({ status: "rejected" });
  expect(pad.switches).toBe(0x0f);
  await settle(controller.handle({ type: "stop" }));
  const toggle = controller.handle({ type: "toggleSound" });
  await elapse(100);
  expect(await settle(controller.handle({ type: "start" }))).toMatchObject({ status: "rejected" });
  await settle(toggle);
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test("a start that failed leaves no speed behind for the next one", async () => {
  const controller = new Controller(new WalkingPad({ staysStill: true }), lastPause);
  expect(await settle(controller.handle({ type: "start", speed: 3 }))).toMatchObject({ status: "rejected" });
  const { target } = await controller.handle({ type: "peek" });
  expect(target).toBeUndefined();
});

const setSpeed = (kmh: number) => [OP.SET_SPEED, (kmh * 100) & 0xff, (kmh * 100) >> 8];

test.each([
  { from: 5, remote: 2, delta: -0.5, to: 1.5 },
  { from: 2, remote: 5, delta: 0.5, to: 5.5 },
])("a step of $delta counts from the $remote km/h set with the remote", async ({ from, remote, delta, to }) => {
  const { pad, controller } = await walking(from);
  await settle(pad.remote(...setSpeed(remote)));
  await elapse(10_000);
  await settle(controller.handle({ type: "changeSpeed", delta }));
  await elapse(10_000);
  expect(pad.speed).toBe(to);
});

test("a start leaves the speed of a moving belt alone when given none", async () => {
  const { pad, controller } = await walking(5);
  await settle(controller.handle({ type: "start" }));
  await elapse(10_000);
  expect(pad.speed).toBe(5);
});

test("a stop goes on when connecting again fails at first", async () => {
  const { pad, controller } = await walking(5, { failedReconnects: 2 });
  pad.loseLink();
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({ status: "fulfilled" });
  expect(pad.speed).toBe(0);
});

test("a stop says so when it cannot connect", async () => {
  const { pad, controller } = await walking(5, { failedReconnects: 99 });
  pad.loseLink();
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({ status: "rejected" });
});

test("a start that loses its connection stops the belt again", async () => {
  const pad = new WalkingPad();
  const start = new Controller(pad, lastPause).handle({ type: "start", speed: 4 });
  void start.catch(() => {});
  await elapse(1500);
  pad.loseLink();
  expect(await settle(start)).toMatchObject({ status: "rejected" });
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

const PAUSE = [OP.STOP_PAUSE, 2];

test.each([
  { quirks: {}, request: { type: "setSpeed", speed: 5 } },
  { quirks: {}, request: { type: "start", speed: 5 } },
  { quirks: { hidesStatus: true }, request: { type: "setSpeed", speed: 5 } },
  { quirks: { hidesStatus: true }, request: { type: "changeSpeed", delta: 0.5 } },
  { quirks: { hidesStatus: true }, request: { type: "status" } },
] as const)(
  "$request.type while the remote stops the belt does not speed up the next start",
  async ({ quirks, request }) => {
    const { pad, controller } = await walking(4, quirks);
    await settle(pad.remote(...PAUSE));
    await elapse(300);
    await settle(controller.handle(request));
    await elapse(20_000);
    expect(pad.speed).toBe(0);
    await settle(pad.remote(OP.START));
    await elapse(COUNTDOWN_MS + 500);
    await settle(pad.remote(...setSpeed(2)));
    await elapse(20_000);
    expect(pad.speed).toBe(2);
  },
);

test("a stop that finds no treadmill says so after one search", async () => {
  const { pad, controller } = await walking(5, { hidesAfterMs: 25_000 });
  pad.loseLink();
  const began = performance.now();
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({
    reason: { message: "No treadmill found. Use the remote to stop." },
  });
  expect(performance.now() - began).toBeLessThan(26_000);
});

test("changes to the treadmill with another name, but not while the belt moves", async () => {
  const { pad, controller } = await walking(3);
  await settle(controller.handle({ type: "status" }, "other"));
  expect(pad.searches).toEqual([undefined]);
  await settle(controller.handle({ type: "stop" }, "other"));
  await settle(controller.handle({ type: "status" }, "other"));
  expect(pad.searches).toEqual([undefined, "other"]);
});

test("a pause keeps what the treadmill counted, and a stop after it does not", async () => {
  const { pad, controller } = await walking(5);
  const paused = await settle(controller.handle({ type: "pause" }));
  expect(paused).toMatchObject({ value: { speed: 0, metres: expect.any(Number) } });
  const { metres } = await controller.handle({ type: "peek" });
  expect(metres).toBeGreaterThan(0);
  await settle(controller.handle({ type: "start", speed: 3 }));
  await elapse(15_000);
  expect(pad.speed).toBe(3);
  expect((await controller.handle({ type: "peek" })).metres).toBeGreaterThan(metres);
  await settle(controller.handle({ type: "pause" }));
  expect(await settle(controller.handle({ type: "stop" }))).toMatchObject({ status: "fulfilled" });
  await elapse(10_000);
  expect(pad.speed).toBe(0);
});

test("a stop during a pause ends the session", async () => {
  const { pad, controller } = await walking(4);
  const ended = vi.spyOn(pad, "end");
  const pause = controller.handle({ type: "pause" });
  await elapse(100);
  await settle(Promise.all([pause, controller.handle({ type: "stop" })]));
  expect(ended).toHaveBeenCalledOnce();
  expect(pad.speed).toBe(0);
});

test("a start after a pause goes back to the speed, but not after a stop or on the next day", async () => {
  const { pad, controller } = await walking(4);
  const restart = async () => {
    await settle(controller.handle({ type: "start" }));
    expect(pad.speed).toBeLessThanOrEqual(1); // Gently, also after a pause.
    await elapse(15_000);
    return pad.speed;
  };
  await settle(controller.handle({ type: "pause" }));
  expect(await restart()).toBe(4);

  await settle(controller.handle({ type: "pause" }));
  await elapse(31 * 60_000);
  expect(await restart()).toBe(4);

  await settle(controller.handle({ type: "pause" }));
  vi.setSystemTime(new Date(2026, 0, 6, 9));
  expect(await restart()).toBe(1);

  await settle(controller.handle({ type: "setSpeed", speed: 3 }));
  await elapse(5000);
  await settle(controller.handle({ type: "pause" }));
  await settle(controller.handle({ type: "stop" }));
  expect(await restart()).toBe(1);
});

test("a start goes back to the speed when the service and the treadmill forgot the session", async () => {
  const { controller } = await walking(4);
  await settle(controller.handle({ type: "pause" }));
  await controller.disconnect();

  const pad = new WalkingPad();
  const later = new Controller(pad, new SavedPause(folder));
  await settle(later.handle({ type: "start" }));
  await elapse(15_000);
  expect(pad.speed).toBe(4);
});

test("a pause keeps the treadmill awake for an hour, and never touches a belt that moves", async () => {
  const { pad, controller } = await walking(3);
  controller.keepAwake();
  await elapse(3000);
  expect(pad.speed).toBe(3);

  await settle(controller.handle({ type: "pause" }));
  const heard = pad.pauses;
  controller.keepAwake();
  await elapse(1000);
  expect(pad.pauses).toBe(heard + 1);
  expect(controller.inUse).toBe(true);

  await elapse(61 * 60_000);
  controller.keepAwake();
  await elapse(1000);
  expect(pad.pauses).toBe(heard + 1);
  expect(controller.inUse).toBe(false);
});
