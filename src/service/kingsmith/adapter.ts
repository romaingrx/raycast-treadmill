import { type BleAdapter, type BleAvailability, type BleDevice, STANDING_KMH, type Uuid } from "ftms-treadmill";
import { CH, FTMS_SERVICE, OP, parseTreadmillData } from "ftms-treadmill/protocol";
import type { GattAdapter, GattDevice } from "../bluetooth/gatt";
import { SETTINGS_SERVICE, toggleSound } from "./sound";

const NAME_PREFIX = "KS-";
const STEPS_FLAG = 1 << 13;
const STEPS_SIZE = 3;
const SPEED_ACCEPTED = [OP.RESPONSE, OP.SET_SPEED, 1];

/** Adds what KingSmith treadmills (WalkingPad) do their own way. Leaves others as they are. */
export class KingSmithAdapter implements BleAdapter {
  private device: KingSmithDevice | undefined;

  constructor(private readonly inner: GattAdapter) {}

  get kind(): string {
    return this.inner.kind;
  }

  /** Undefined until the treadmill says, if it counts them at all. */
  get steps(): number | undefined {
    return this.device?.steps;
  }

  availability(): Promise<BleAvailability> {
    return this.inner.availability();
  }

  async requestDevice(services: Uuid[]): Promise<BleDevice> {
    const device = await this.inner.requestDevice([...services, SETTINGS_SERVICE]);
    this.device = device.name?.startsWith(NAME_PREFIX) ? new KingSmithDevice(device, device.name) : undefined;
    return this.device ?? device;
  }

  /** Disconnect afterwards: see toggleSound. */
  async toggleSound(): Promise<boolean> {
    if (!this.device) throw new Error("Only the sound of a KingSmith treadmill can be switched");
    return this.device.toggleSound();
  }
}

class KingSmithDevice implements BleDevice {
  steps: number | undefined;
  private moving = false;
  private heldSpeed: Uint8Array | undefined;
  private reply: (data: DataView) => void = () => {};

  constructor(
    private readonly inner: GattDevice,
    readonly name: string,
  ) {}

  get connected(): boolean {
    return this.inner.connected;
  }

  connect(): Promise<void> {
    return this.inner.connect();
  }

  disconnect(): void {
    this.inner.disconnect();
  }

  onDisconnected(callback: () => void): void {
    this.inner.onDisconnected(callback);
  }

  read(service: Uuid, characteristic: Uuid): Promise<DataView> {
    return this.inner.read(service, characteristic);
  }

  subscribe(service: Uuid, characteristic: Uuid, callback: (data: DataView) => void): Promise<void> {
    if (characteristic === CH.control) this.reply = callback;
    if (characteristic !== CH.treadmillData) return this.inner.subscribe(service, characteristic, callback);
    return this.inner.subscribe(service, characteristic, (data) => {
      this.receive(data);
      callback(data);
    });
  }

  /**
   * ftms-treadmill sets the speed before it starts the belt, but a speed for a
   * belt that stands makes the pad drop the connection. So it waits here until
   * the belt moves.
   */
  async write(service: Uuid, characteristic: Uuid, data: Uint8Array): Promise<void> {
    const [command] = data;
    if (command === OP.SET_SPEED && !this.moving) {
      this.heldSpeed = data;
      this.reply(new DataView(Uint8Array.from(SPEED_ACCEPTED).buffer));
      return;
    }
    if (command === OP.SET_SPEED || command === OP.STOP_PAUSE) this.heldSpeed = undefined;
    await this.inner.write(service, characteristic, data);
  }

  toggleSound(): Promise<boolean> {
    return toggleSound(this.inner, this.name);
  }

  private receive(data: DataView): void {
    this.steps = parseSteps(data) ?? this.steps;
    const { speed } = parseTreadmillData(data);
    if (speed === undefined) return;
    this.moving = speed >= STANDING_KMH;
    const { heldSpeed } = this;
    if (!this.moving || !heldSpeed) return;
    this.heldSpeed = undefined;
    // If this fails, the belt keeps the speed it started with, which the next reading shows.
    this.inner.write(FTMS_SERVICE, CH.control, heldSpeed).catch(console.error);
  }
}

/** KingSmith adds a step counter to the standard data, behind a flag that the standard reserves. */
export function parseSteps(data: DataView): number | undefined {
  if (data.byteLength < 2 + STEPS_SIZE || !(data.getUint16(0, true) & STEPS_FLAG)) return undefined;
  return data.getUint16(data.byteLength - STEPS_SIZE, true);
}
