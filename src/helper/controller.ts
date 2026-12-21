import { setTimeout as sleep } from "node:timers/promises";
import { createTreadmill, MOVING_KMH, STANDING_KMH, type TreadmillData } from "ftms-treadmill";
import { OP } from "ftms-treadmill/protocol";
import type { Request, Snapshot } from "../shared/protocol";
import type { GattAdapter } from "./gatt";
import { KingSmithAdapter } from "./kingsmith";
import { waitUntil } from "./wait";

const CONNECT_ATTEMPTS = 3;
/** A connection that sends nothing for this long is of no use. */
const SILENT_MS = 5000;
const DISCONNECT_MS = 2000;
const START_TIMEOUT_MS = 15_000;
const STOP_TIMEOUT_MS = 45_000;
const RAMP_DOWN_MS = 12_000;
const REPLY_MS = 1000;
const RETRY_MS = 200;
/** Longer than a treadmill counts down before its belt moves. */
const COUNTDOWN_MS = 6000;
/** How long the belt may take to reach the last speed that was sent. */
const SPEED_UP_MS = 4000;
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
  private switchingSound: Promise<boolean> | undefined;
  private linked = false;

  constructor(adapter: GattAdapter, log: (message: string) => void = () => {}) {
    this.adapter = new KingSmithAdapter(adapter);
    this.treadmill.on("data", (data) => this.receive(data));
    this.treadmill.on("log", log);
    this.treadmill.on("notice", (notice) => log(JSON.stringify(notice)));
    this.treadmill.on("controlResponse", ({ requestOp, result }) => log(`command ${requestOp} answered ${result}`));
    this.treadmill.on("machineStatus", ({ hex }) => log(`status ${hex}`));
    this.treadmill.on("disconnected", () => {
      this.linked = false;
      this.reading = undefined;
    });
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
        await this.adjust(() => this.treadmill.setSpeed(this.stepped(request.delta)));
        break;
    }
    return this.snapshot();
  }

  async disconnect(): Promise<void> {
    this.treadmill.disconnect();
    await waitUntil(() => !this.linked, DISCONNECT_MS);
  }

  private get speed(): number {
    return this.reading?.data.speed ?? 0;
  }

  /** Everyone who waits shares one attempt. */
  private async connect(): Promise<void> {
    // It ends the connection, and the pad is silent until then.
    await this.switchingSound?.catch(() => {});
    if (this.linked && this.reading && performance.now() - this.reading.at < SILENT_MS) return;
    this.connecting ??= this.establish().finally(() => (this.connecting = undefined));
    return this.connecting;
  }

  private async establish(): Promise<void> {
    if (this.linked) await this.disconnect();
    // KingSmith pads sometimes ignore the subscriptions of a new connection.
    for (let attempt = 0; attempt < CONNECT_ATTEMPTS; attempt++) {
      this.reading = undefined;
      const { deviceName } = await this.treadmill.connect(this.adapter);
      this.linked = true;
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
      if (this.moving) {
        if (speed !== undefined) this.treadmill.setSpeed(this.checked(speed));
        return;
      }
      // Without a speed, the library goes back to the last one asked for.
      this.treadmill.setSpeed(speed === undefined ? this.range.min : this.checked(speed));
      const sent = await this.treadmill.start();
      starting.signal.throwIfAborted();
      const started = () => this.speed >= MOVING_KMH;
      if (sent) await waitUntil(() => started() || !this.linked, START_TIMEOUT_MS, starting.signal);
      if (started()) return;
      // The belt may still start, or someone may start it with the remote: it
      // must not go to the speed that was asked for here.
      await this.stop();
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
    const snapshot = this.snapshot();
    this.switchingSound = this.adapter.toggleSound().finally(async () => {
      await this.disconnect();
      this.switchingSound = undefined;
    });
    return { ...snapshot, sound: await this.switchingSound };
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
    const asked = performance.now();
    const standsFor = (ms: number) => this.standsSince(asked, ms);
    let failures = 0;
    while (performance.now() - asked < STOP_TIMEOUT_MS) {
      try {
        await this.connect();
      } catch (error) {
        if (++failures === CONNECT_ATTEMPTS) throw error;
        continue;
      }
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

  /** Counts up to the last reading: what came after it is not known. */
  private standsSince(start: number, ms: number): boolean {
    const { reading } = this;
    if (reading?.stillSince === undefined || performance.now() - reading.at > FRESH_MS) return false;
    return reading.at - Math.max(reading.stillSince, start) >= ms;
  }

  private receive(data: TreadmillData): void {
    if (data.speed === undefined) return;
    const at = performance.now();
    const stillSince = data.speed < STANDING_KMH ? (this.reading?.stillSince ?? at) : undefined;
    this.reading = { data, at, stillSince };
  }

  /** Where the belt is going. Undefined once it is there, as the remote can change the speed too. */
  private get target(): number | undefined {
    const { target, ramping, lastCommand } = this.treadmill.state;
    const speedingUp = ramping || (lastCommand !== null && performance.now() - lastCommand.at < SPEED_UP_MS);
    return speedingUp ? (target ?? undefined) : undefined;
  }

  private stepped(delta: number): number {
    const { min, max } = this.range;
    return Math.min(max, Math.max(min, (this.target ?? this.speed) + delta));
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
      target: this.target,
      range: this.range,
      metres: dist,
      seconds: time,
      kcal,
      steps: this.adapter.steps,
    };
  }
}
