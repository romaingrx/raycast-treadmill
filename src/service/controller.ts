import type { Counts, Request, Snapshot } from "../protocol/messages";
import { ACTIONS, type RequestOf, type Treadmill } from "./actions";
import { Belt } from "./belt";
import type { GattAdapter } from "./bluetooth/gatt";
import { Connection } from "./connection";
import type { LastPause } from "./paused";

/** Carries out the requests of the commands. */
export class Controller implements Treadmill {
  readonly connection: Connection;
  readonly belt: Belt;

  constructor(
    adapter: GattAdapter,
    lastPause: LastPause,
    log: (message: string) => void = () => {},
    record: (counts: Partial<Counts>) => void = () => {},
  ) {
    this.connection = new Connection(adapter, log);
    this.belt = new Belt(this.connection, lastPause);
    this.connection.treadmill.on("data", () => record(this.connection.counts));
  }

  /** Whether someone walks, or will go on soon. */
  get inUse(): boolean {
    return this.connection.moving || this.belt.paused;
  }

  /** Call it every minute. */
  keepAwake(): void {
    this.belt.keepAwake();
  }

  async handle(request: Request, treadmillName?: string): Promise<Snapshot> {
    if (request.type !== "peek") this.connection.choose(treadmillName);
    return (await this.carryOut(request.type, request)) ?? this.snapshot();
  }

  disconnect(): Promise<void> {
    return this.connection.disconnect();
  }

  readonly snapshot = (): Snapshot => {
    const { reporting, name, speed, counts } = this.connection;
    if (!reporting) throw new Error("Not connected to a treadmill");
    const { target, range } = this.belt;
    return { name, speed, target, range, metres: 0, seconds: 0, kcal: 0, steps: 0, ...counts };
  };

  /** Takes the type on its own, so that TypeScript can match the action to its request. */
  private carryOut<T extends keyof RequestOf>(type: T, request: RequestOf[T]): Promise<Snapshot | void> {
    return ACTIONS[type](this, request);
  }
}
