import { createTreadmill, STANDING_KMH, type TreadmillData } from "ftms-treadmill";
import type { Counts } from "../protocol/messages";
import type { GattAdapter } from "./bluetooth/gatt";
import { KingSmithAdapter } from "./kingsmith/adapter";
import { waitUntil } from "./wait";

export const CONNECT_ATTEMPTS = 3;
/** A connection that sends nothing for this long is of no use. */
const SILENT_MS = 5000;
const DISCONNECT_MS = 2000;
/** A reading older than this says nothing about the belt now. */
const FRESH_MS = 2500;

interface Reading {
  data: TreadmillData;
  at: number;
  /** Since when the belt stands. Undefined while it moves. */
  stillSince: number | undefined;
}

/** Keeps the treadmill connected, and knows what it last reported. */
export class Connection {
  readonly treadmill = createTreadmill();
  private readonly adapter: KingSmithAdapter;
  private deviceName: string | undefined;
  private reading: Reading | undefined;
  private connecting: Promise<void> | undefined;
  private soundSwitch: Promise<boolean> | undefined;
  private isLinked = false;

  /** The name that the current connection was made for. */
  private connectedFor: string | undefined;

  constructor(
    private readonly gatt: GattAdapter,
    log: (message: string) => void,
  ) {
    this.adapter = new KingSmithAdapter(gatt);
    this.treadmill.on("data", (data) => this.receive(data));
    this.treadmill.on("log", log);
    this.treadmill.on("notice", (notice) => log(JSON.stringify(notice)));
    this.treadmill.on("controlResponse", ({ requestOp, result }) => log(`command ${requestOp} answered ${result}`));
    this.treadmill.on("machineStatus", ({ hex }) => log(`status ${hex}`));
    this.treadmill.on("disconnected", () => {
      this.isLinked = false;
      this.reading = undefined;
    });
  }

  /** Takes effect with the next connect. */
  choose(name: string | undefined): void {
    this.gatt.name = name;
  }

  get linked(): boolean {
    return this.isLinked;
  }

  get name(): string | undefined {
    return this.deviceName;
  }

  /** Whether the treadmill sent anything since it connected. */
  get reporting(): boolean {
    return this.reading !== undefined;
  }

  /** Only what the treadmill said: not all of them count everything. */
  get counts(): Partial<Counts> {
    const { dist, time, kcal } = this.reading?.data ?? {};
    const counts = { metres: dist, seconds: time, kcal, steps: this.adapter.steps };
    return Object.fromEntries(Object.entries(counts).filter(([, count]) => count !== undefined));
  }

  get speed(): number {
    return this.reading?.data.speed ?? 0;
  }

  get moving(): boolean {
    return this.speed >= STANDING_KMH;
  }

  get switchingSound(): boolean {
    return this.soundSwitch !== undefined;
  }

  /** Everyone who waits shares one attempt. */
  async connect(): Promise<void> {
    // It ends the connection, and the pad is silent until then.
    await this.soundSwitch?.catch(() => {});
    const answers = this.linked && this.reading && performance.now() - this.reading.at < SILENT_MS;
    // Another treadmill was chosen, but one that moves must stay within reach of a stop.
    const isChosen = this.moving || this.connectedFor === this.gatt.name;
    if (answers && isChosen) return;
    this.connecting ??= this.establish().finally(() => (this.connecting = undefined));
    return this.connecting;
  }

  private async establish(): Promise<void> {
    if (this.linked) await this.disconnect();
    // KingSmith pads sometimes ignore the subscriptions of a new connection.
    for (let attempt = 0; attempt < CONNECT_ATTEMPTS; attempt++) {
      this.reading = undefined;
      this.connectedFor = this.gatt.name;
      const { deviceName } = await this.treadmill.connect(this.adapter);
      this.isLinked = this.treadmill.state.connected; // It may be gone again.
      this.deviceName = deviceName;
      if (await waitUntil(() => this.reading !== undefined, FRESH_MS)) return;
      await this.disconnect();
    }
    throw new Error("The treadmill sent no data");
  }

  async disconnect(): Promise<void> {
    this.treadmill.disconnect();
    await waitUntil(() => !this.linked, DISCONNECT_MS);
  }

  /** Returns whether the sound is on now. Ends the connection, so only for a belt that stands. */
  toggleSound(): Promise<boolean> {
    this.soundSwitch ??= this.adapter.toggleSound().finally(async () => {
      await this.disconnect();
      this.soundSwitch = undefined;
    });
    return this.soundSwitch;
  }

  /** Counts up to the last reading: what came after it is not known. */
  standsSince(start: number, ms: number): boolean {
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
}
