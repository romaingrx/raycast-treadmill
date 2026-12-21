import { setTimeout as sleep } from "node:timers/promises";
import { createTreadmill, MOVING_KMH, STANDING_KMH, type TreadmillData } from "ftms-treadmill";
import { OP } from "ftms-treadmill/protocol";
import type { Request, Snapshot } from "../shared/protocol";
import type { GattAdapter } from "./gatt";
import { KingSmithAdapter } from "./kingsmith";
import { waitUntil } from "./wait";

const CONNECT_ATTEMPTS = 3;
const DISCONNECT_MS = 2000;
const START_TIMEOUT_MS = 15_000;
const STOP_TIMEOUT_MS = 30_000;
const RAMP_DOWN_MS = 12_000;
const REPLY_MS = 1000;
const RETRY_MS = 200;
/** Longer than a treadmill counts down before its belt moves. */
const COUNTDOWN_MS = 5000;
const SETTLED_MS = 1000;
/** A reading older than this says nothing about the belt now. */
const FRESH_MS = 2500;
const RESULT_OK = 1;

interface Reading {
  data: TreadmillData;
  at: number;
  /** Since when the belt stands. Undefined while it moves. */
  stillSince: number | undefined;
}

/** Carries out requests on the treadmill. A stop overrides everything else. */
export class Controller {
  private readonly treadmill = createTreadmill();
  private readonly adapter: KingSmithAdapter;
  private name: string | undefined;
  private reading: Reading | undefined;
  private connecting: Promise<void> | undefined;
  private starting: AbortController | undefined;
  private stopping: Promise<void> | undefined;
  private switchingSound = false;

  constructor(adapter: GattAdapter, log: (message: string) => void = () => {}) {
    this.adapter = new KingSmithAdapter(adapter);
    this.treadmill.on("data", (data) => this.receive(data));
    this.treadmill.on("log", log);
    this.treadmill.on("notice", (notice) => log(JSON.stringify(notice)));
    this.treadmill.on("controlResponse", ({ requestOp, result }) => log(`command ${requestOp} answered ${result}`));
    this.treadmill.on("machineStatus", ({ hex }) => log(`status ${hex}`));
    this.treadmill.on("disconnected", () => (this.reading = undefined));
  }

  get moving(): boolean {
    return this.speed >= STANDING_KMH;
  }

  async handle(request: Request): Promise<Snapshot> {
    switch (request.type) {
      case "peek":
        break;
      case "status":
        await this.connect();
        break;
      case "start":
        await this.start(request.speed);
        break;
      case "stop":
        await this.stop();
        break;
      case "setSpeed":
        await this.adjust(() => this.treadmill.setSpeed(this.checked(request.speed)));
        break;
      case "toggleSound":
        return this.toggleSound();
      case "changeSpeed":
        await this.adjust(() => this.treadmill.changeSpeed(request.delta));
        break;
    }
    return this.snapshot();
  }

  async disconnect(): Promise<void> {
    this.treadmill.disconnect();
    await waitUntil(() => !this.treadmill.state.connected, DISCONNECT_MS);
  }

  private get speed(): number {
    return this.reading?.data.speed ?? 0;
  }

  /** Everyone who waits shares one attempt. */
  private connect(): Promise<void> {
    if (this.reading && this.treadmill.state.connected && !this.connecting) return Promise.resolve();
    this.connecting ??= this.establish().finally(() => (this.connecting = undefined));
    return this.connecting;
  }

  private async establish(): Promise<void> {
    // KingSmith pads sometimes ignore the subscriptions of a new connection.
    for (let attempt = 0; attempt < CONNECT_ATTEMPTS; attempt++) {
      const { deviceName } = await this.treadmill.connect(this.adapter);
      this.name = deviceName;
      if (await waitUntil(() => this.reading !== undefined, FRESH_MS)) return;
      await this.disconnect();
    }
    throw new Error("The treadmill sent no data");
  }

  private async start(speed?: number): Promise<void> {
    if (this.stopping) throw new Error("The treadmill is still stopping");
    if (this.starting) throw new Error("The treadmill is already starting");
    if (this.switchingSound) throw new Error("The treadmill is still switching its sound");
    const starting = new AbortController();
    this.starting = starting;
    try {
      await this.connect();
      starting.signal.throwIfAborted();
      // Without a speed, the library goes back to the last one asked for.
      this.treadmill.setSpeed(speed === undefined ? this.treadmill.state.deviceRange.min : this.checked(speed));
      if (this.moving) return;
      const sent = await this.treadmill.start();
      starting.signal.throwIfAborted();
      const started = sent && (await waitUntil(() => this.speed >= MOVING_KMH, START_TIMEOUT_MS, starting.signal));
      if (started) return;
      // Or it would speed up to what was asked for whenever someone starts it with the remote.
      await this.treadmill.stop();
      throw new Error("The belt did not start");
    } finally {
      this.starting = undefined;
    }
  }

  private async adjust(change: () => number | null): Promise<void> {
    await this.connect();
    if (this.stopping || !this.moving) throw new Error("The belt is not running");
    if (change() === null) throw new Error("The treadmill cannot go to that speed");
  }

  /** Only while the belt stands, because it takes a new connection afterwards. */
  private async toggleSound(): Promise<Snapshot> {
    await this.connect();
    if (this.moving || this.starting || this.stopping) throw new Error("Stop the belt first");
    if (this.switchingSound) throw new Error("The treadmill is still switching its sound");
    this.switchingSound = true;
    try {
      const snapshot = this.snapshot();
      return { ...snapshot, sound: await this.adapter.toggleSound() };
    } finally {
      await this.disconnect();
      this.switchingSound = false;
    }
  }

  private stop(): Promise<void> {
    this.starting?.abort(new Error("Stopped"));
    this.stopping ??= this.bringToStandstill()
      .catch((error: unknown) => {
        throw new Error(`${error instanceof Error ? error.message : error}. Use the remote to stop.`);
      })
      .finally(() => (this.stopping = undefined));
    return this.stopping;
  }

  /**
   * Returns only when the belt stands still for sure. The library sends a stop,
   * but does not wait for what comes of it, and KingSmith pads refuse one in two
   * cases: while the belt moves (they want a pause first), and during the
   * countdown, when the speed is still zero.
   */
  private async bringToStandstill(): Promise<void> {
    await this.connect();
    const asked = performance.now();
    const standsFor = (ms: number) => this.standsSince(asked, ms);
    while (performance.now() - asked < STOP_TIMEOUT_MS) {
      await this.connect(); // It may get lost on the way.
      if ((await this.accepts(() => this.treadmill.pause())) || (await this.accepts(() => this.treadmill.stop()))) {
        if (!(await waitUntil(() => standsFor(SETTLED_MS), RAMP_DOWN_MS))) continue;
        await this.treadmill.stop(); // Ends a paused session.
        return;
      }
      if (standsFor(COUNTDOWN_MS)) return;
      await sleep(RETRY_MS);
    }
    throw new Error("The belt did NOT stop");
  }

  /** Sends a stop or a pause, and tells whether the treadmill said yes. */
  private async accepts(send: () => Promise<boolean>): Promise<boolean> {
    let result: number | undefined;
    const unsubscribe = this.treadmill.on("controlResponse", (response) => {
      if (response.requestOp === OP.STOP_PAUSE) result ??= response.result;
    });
    try {
      if (!(await send())) return false;
      await waitUntil(() => result !== undefined, REPLY_MS);
      return result === RESULT_OK;
    } finally {
      unsubscribe();
    }
  }

  private standsSince(start: number, ms: number): boolean {
    const now = performance.now();
    const { reading } = this;
    if (reading?.stillSince === undefined || now - reading.at > FRESH_MS) return false;
    return now - Math.max(reading.stillSince, start) >= ms;
  }

  private receive(data: TreadmillData): void {
    if (data.speed === undefined) return;
    const at = performance.now();
    const stillSince = data.speed < STANDING_KMH ? (this.reading?.stillSince ?? at) : undefined;
    this.reading = { data, at, stillSince };
  }

  private checked(speed: number): number {
    const { min, max } = this.range;
    if (speed < min || speed > max) throw new Error(`The speed must be ${min} to ${max} km/h`);
    return speed;
  }

  private get range(): Snapshot["range"] {
    const { deviceRange, effectiveMax } = this.treadmill.state;
    return { min: deviceRange.min, max: effectiveMax };
  }

  private snapshot(): Snapshot {
    if (!this.reading) throw new Error("Not connected to a treadmill");
    const { dist = 0, time = 0, kcal = 0 } = this.reading.data;
    return {
      name: this.name,
      speed: this.speed,
      target: this.treadmill.state.target ?? undefined,
      range: this.range,
      metres: dist,
      seconds: time,
      kcal,
      steps: this.adapter.steps,
    };
  }
}
