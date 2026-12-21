import { setTimeout as sleep } from "node:timers/promises";
import noble, { type Characteristic, type Peripheral } from "@stoprocent/noble";
import type { BleAvailability } from "ftms-treadmill";
import { FTMS_SERVICE } from "ftms-treadmill/protocol";
import type { AnyUuid, GattAdapter, GattDevice } from "./gatt";
import { waitUntil, withTimeout } from "../wait";

const PERMISSION_MS = 30_000;
const SCAN_MS = 25_000;
const CONNECT_MS = 15_000;
const ANSWER_MS = 5000;
/** KingSmith firmware loses subscriptions that arrive close together. */
const SUBSCRIBE_PAUSE_MS = 200;

const nobleUuid = (uuid: AnyUuid): string => (typeof uuid === "string" ? uuid : uuid.toString(16).padStart(4, "0"));
const toDataView = (data: Buffer): DataView => new DataView(data.buffer, data.byteOffset, data.byteLength);

/** Lets ftms-treadmill use the Bluetooth of the Mac. */
export class NobleAdapter implements GattAdapter {
  readonly kind = "noble";

  /** Takes the first treadmill it finds, unless it is given a name. */
  constructor(private readonly name?: string) {}

  async availability(): Promise<BleAvailability> {
    return noble.state === "poweredOn" ? { ok: true } : { ok: false, reason: "no-adapter" };
  }

  async requestDevice(services: AnyUuid[]): Promise<GattDevice> {
    await waitForBluetooth();
    return new NobleDevice(await this.scan(), services);
  }

  private async scan(): Promise<Peripheral> {
    let found: Peripheral | undefined;
    const onDiscover = (peripheral: Peripheral) => {
      if (this.matches(peripheral)) found ??= peripheral;
    };
    noble.on("discover", onDiscover);
    try {
      await noble.startScanningAsync([], true);
      await waitUntil(() => found !== undefined, SCAN_MS);
    } finally {
      noble.removeListener("discover", onDiscover);
      await noble.stopScanningAsync();
    }
    if (!found) throw new Error("No treadmill found. Is it on, and is its phone app closed?");
    return found;
  }

  private matches({ advertisement }: Peripheral): boolean {
    if (!advertisement.serviceUuids?.includes(nobleUuid(FTMS_SERVICE))) return false;
    if (this.name && advertisement.localName !== this.name) return false;
    // Bikes and rowers use this service too: a flags byte, then the machine
    // types, where the first bit is the treadmill.
    const machine = advertisement.serviceData?.find(({ uuid }) => uuid === nobleUuid(FTMS_SERVICE))?.data;
    return !machine || machine.length < 3 || (machine.readUInt16LE(1) & 1) === 1;
  }
}

async function waitForBluetooth(): Promise<void> {
  // Long enough for the person to answer the permission prompt.
  await waitUntil(() => noble.state !== "unknown" && noble.state !== "resetting", PERMISSION_MS);
  switch (noble.state) {
    case "poweredOn":
      return;
    case "poweredOff":
      throw new Error("Bluetooth is off");
    case "unauthorized":
      throw new Error("Allow Bluetooth for Raycast in System Settings > Privacy & Security");
    default:
      throw new Error("Bluetooth is not ready. Did macOS ask to allow it?");
  }
}

class NobleDevice implements GattDevice {
  private readonly characteristics = new Map<string, Characteristic>();

  constructor(
    private readonly peripheral: Peripheral,
    private readonly services: AnyUuid[],
  ) {}

  get name(): string | undefined {
    return this.peripheral.advertisement.localName;
  }

  get connected(): boolean {
    return this.peripheral.state === "connected";
  }

  async connect(): Promise<void> {
    try {
      await withTimeout(this.establish(), CONNECT_MS);
    } catch (error) {
      this.peripheral.cancelConnect();
      throw error;
    }
  }

  private async establish(): Promise<void> {
    await this.peripheral.connectAsync();
    const services = await this.peripheral.discoverServicesAsync(this.services.map(nobleUuid));
    for (const service of services) {
      for (const characteristic of await service.discoverCharacteristicsAsync()) {
        this.characteristics.set(`${service.uuid}/${characteristic.uuid}`, characteristic);
      }
    }
  }

  disconnect(): void {
    void this.peripheral.disconnectAsync();
  }

  onDisconnected(callback: () => void): void {
    this.peripheral.once("disconnect", callback);
  }

  async read(service: AnyUuid, characteristic: AnyUuid): Promise<DataView> {
    return toDataView(await withTimeout(this.find(service, characteristic).readAsync(), ANSWER_MS));
  }

  async subscribe(service: AnyUuid, characteristic: AnyUuid, callback: (data: DataView) => void): Promise<void> {
    const found = this.find(service, characteristic);
    found.on("data", (data) => callback(toDataView(data)));
    await withTimeout(found.subscribeAsync(), ANSWER_MS);
    await sleep(SUBSCRIBE_PAUSE_MS);
  }

  async write(service: AnyUuid, characteristic: AnyUuid, data: Uint8Array): Promise<void> {
    const found = this.find(service, characteristic);
    await found.writeAsync(Buffer.from(data), !found.properties.includes("write"));
  }

  private find(service: AnyUuid, characteristic: AnyUuid): Characteristic {
    const found = this.characteristics.get(`${nobleUuid(service)}/${nobleUuid(characteristic)}`);
    if (!found) throw new Error(`The treadmill has no characteristic ${nobleUuid(characteristic)}`);
    return found;
  }
}
