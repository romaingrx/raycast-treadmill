import type { Counts, Request, Snapshot } from "../protocol/messages";
import { Belt } from "./belt";
import type { GattAdapter } from "./bluetooth/gatt";
import { Connection } from "./connection";
import type { LastPause } from "./paused";

/** Carries out the requests of the commands. */
export class Controller {
  private readonly connection: Connection;
  private readonly belt: Belt;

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
    switch (request.type) {
      case "peek":
        break;
      case "status":
        await this.connection.connect();
        break;
      case "start":
        await this.belt.start(request.speed);
        break;
      case "stop":
        await this.belt.stop();
        break;
      case "pause":
        await this.belt.pause();
        break;
      case "setSpeed":
        await this.belt.setSpeed(request.speed);
        break;
      case "changeSpeed":
        await this.belt.changeSpeed(request.delta);
        break;
      case "toggleSound":
        return this.toggleSound();
    }
    return this.snapshot();
  }

  disconnect(): Promise<void> {
    return this.connection.disconnect();
  }

  private async toggleSound(): Promise<Snapshot> {
    await this.connection.connect();
    if (this.belt.busy || this.connection.moving) throw new Error("Stop the belt first");
    if (this.connection.switchingSound) throw new Error("The treadmill is still switching its sound");
    const snapshot = this.snapshot(); // The connection is gone afterwards.
    return { ...snapshot, sound: await this.connection.toggleSound() };
  }

  private snapshot(): Snapshot {
    const { reporting, name, speed, counts } = this.connection;
    if (!reporting) throw new Error("Not connected to a treadmill");
    const { target, range } = this.belt;
    return { name, speed, target, range, metres: 0, seconds: 0, kcal: 0, steps: 0, ...counts };
  }
}
