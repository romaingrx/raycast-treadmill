import { setTimeout as sleep } from "node:timers/promises";
import { MOVING_KMH } from "ftms-treadmill";
import { OP } from "ftms-treadmill/protocol";
import type { Snapshot } from "../protocol/messages";
import { CONNECT_ATTEMPTS, type Connection } from "./connection";
import type { LastPause } from "./paused";
import { waitUntil } from "./wait";

const START_TIMEOUT_MS = 15_000;
const STOP_TIMEOUT_MS = 45_000;
const RECONNECT_MS = 10_000;
const RAMP_DOWN_MS = 12_000;
const REPLY_MS = 1000;
const RETRY_MS = 200;
/** Longer than a treadmill counts down before its belt moves. */
const COUNTDOWN_MS = 6000;
/** How long the belt may take to reach the last speed that was sent. */
const SPEED_UP_MS = 4000;
const SETTLED_MS = 1000;
const RESULT_OK = 1;
/** A pause that takes longer is over: the treadmill may sleep, and its phone app may connect. */
const KEEP_AWAKE_MS = 60 * 60_000;

/** Moves the belt. A stop overrides everything else. */
export class Belt {
  private starting: AbortController | undefined;
  private stopping: Promise<void> | undefined;
  /** Whether to end the session once the belt stands. */
  private ending = false;
  private wasMoving = false;

  constructor(
    private readonly connection: Connection,
    private readonly lastPause: LastPause,
  ) {
    connection.treadmill.on("data", () => this.forgetSpeedAtStandstill());
  }

  /** Whether a start or a stop is under way. */
  get busy(): boolean {
    return this.starting !== undefined || this.stopping !== undefined;
  }

  /** Whether someone paused, and will likely go on soon. */
  get paused(): boolean {
    const pause = this.lastPause.get();
    return pause !== undefined && Date.now() - Date.parse(pause.at) < KEEP_AWAKE_MS;
  }

  /**
   * A paused pad ends the session after some minutes, and then switches its
   * Bluetooth off. Another pause changes nothing on a belt that stands, but tells
   * the pad that someone is there.
   */
  keepAwake(): void {
    if (this.paused && this.connection.linked && !this.connection.moving && !this.busy)
      void this.connection.treadmill.pause();
  }

  /** Where the belt is going. Undefined once it is there, as the remote can change the speed too. */
  get target(): number | undefined {
    const { target, ramping, lastCommand } = this.connection.treadmill.state;
    const speedingUp = ramping || (lastCommand !== null && performance.now() - lastCommand.at < SPEED_UP_MS);
    return speedingUp ? (target ?? undefined) : undefined;
  }

  get range(): Snapshot["range"] {
    const { deviceRange, effectiveMax } = this.connection.treadmill.state;
    return { min: deviceRange.min, max: effectiveMax };
  }

  async start(speed?: number): Promise<void> {
    if (this.stopping) throw new Error("The treadmill is still stopping");
    if (this.starting) throw new Error("The treadmill is already starting");
    if (this.connection.switchingSound) throw new Error("The treadmill is still switching its sound");
    const starting = new AbortController();
    this.starting = starting;
    try {
      await this.connection.connect();
      starting.signal.throwIfAborted();
      if (this.slowingDown) throw new Error("The belt is still stopping");
      if (this.connection.moving) {
        if (speed !== undefined) this.connection.treadmill.setSpeed(this.checked(speed));
        return;
      }
      // Without a speed, the library goes back to the last one asked for.
      this.connection.treadmill.setSpeed(this.checked(speed ?? this.lastPause.get()?.speed ?? this.range.min));
      const sent = await this.connection.treadmill.start();
      starting.signal.throwIfAborted();
      const started = () => this.connection.speed >= MOVING_KMH;
      if (sent) await waitUntil(() => started() || !this.connection.linked, START_TIMEOUT_MS, starting.signal);
      if (started()) {
        this.lastPause.set(undefined);
        return;
      }
      // The belt may still start, or someone may start it with the remote: it
      // must not go to the speed that was asked for here.
      await this.stop();
      throw new Error("The belt did not start");
    } finally {
      this.starting = undefined;
    }
  }

  async setSpeed(speed: number): Promise<void> {
    await this.adjust(() => this.checked(speed));
  }

  async changeSpeed(delta: number): Promise<void> {
    await this.adjust(() => {
      const { min, max } = this.range;
      return Math.min(max, Math.max(min, (this.target ?? this.connection.speed) + delta));
    });
  }

  /** Also ends the session, so the treadmill counts from zero again. */
  stop(): Promise<void> {
    this.ending = true;
    this.lastPause.set(undefined);
    return this.halt();
  }

  /** A start then goes back to the speed of now. */
  pause(): Promise<void> {
    if (this.connection.moving && !this.stopping && !this.slowingDown) {
      this.lastPause.set(this.target ?? this.connection.speed);
    }
    return this.halt();
  }

  private halt(): Promise<void> {
    this.starting?.abort(new Error("Stopped"));
    this.stopping ??= this.bringToStandstill()
      .catch((error: unknown) => {
        throw new Error(`${error instanceof Error ? error.message : error}. Use the remote to stop.`);
      })
      .finally(() => {
        this.stopping = undefined;
        this.ending = false;
      });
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
    let failures = 0;
    while (performance.now() - asked < STOP_TIMEOUT_MS) {
      try {
        await this.connection.connect();
      } catch (error) {
        // After a long search, the person must know at once to use the remote.
        if (++failures === CONNECT_ATTEMPTS || performance.now() - asked > RECONNECT_MS) throw error;
        continue;
      }
      if (
        (await this.accepts(() => this.connection.treadmill.pause())) ||
        (this.ending && (await this.accepts(() => this.connection.treadmill.stop())))
      ) {
        // What it reported before may be from the end of the countdown.
        const accepted = performance.now();
        if (!(await waitUntil(() => this.connection.standsSince(accepted, SETTLED_MS), RAMP_DOWN_MS))) continue;
        if (this.ending) await this.connection.treadmill.stop();
        return;
      }
      if (this.connection.standsSince(asked, COUNTDOWN_MS)) return;
      await sleep(RETRY_MS);
    }
    throw new Error("The belt did NOT stop");
  }

  /** Someone stopped it with the remote, and it still moves. */
  private get slowingDown(): boolean {
    return this.connection.moving && this.connection.treadmill.state.belt === "stopping";
  }

  /**
   * The library keeps the last speed when someone stops the belt with the remote
   * and the pad does not say so. The next start with the remote would then speed
   * up to it. A pause makes the library forget, and changes nothing on a belt
   * that stands.
   */
  private forgetSpeedAtStandstill(): void {
    const { moving } = this.connection;
    if (this.wasMoving && !moving && !this.busy) void this.connection.treadmill.pause();
    this.wasMoving = moving;
  }

  private async adjust(speed: () => number): Promise<void> {
    await this.connection.connect();
    if (this.stopping || this.slowingDown || !this.connection.moving) throw new Error("The belt is not running");
    this.connection.treadmill.setSpeed(speed());
  }

  /** Sends a stop or a pause, and tells whether the treadmill said yes. */
  private async accepts(send: () => Promise<boolean>): Promise<boolean> {
    let result: number | undefined;
    const unsubscribe = this.connection.treadmill.on("controlResponse", (response) => {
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

  private checked(speed: number): number {
    const { min, max } = this.range;
    if (speed < min || speed > max) throw new Error(`The speed must be ${min} to ${max} km/h`);
    return speed;
  }
}
