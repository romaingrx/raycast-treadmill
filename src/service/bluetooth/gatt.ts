import type { BleAdapter, BleDevice, Uuid } from "ftms-treadmill";

/** A 16-bit standard UUID, or a full one in lower case without dashes. */
export type AnyUuid = Uuid | string;

/** ftms-treadmill's device, which can also reach characteristics outside the standard. */
export interface GattDevice extends BleDevice {
  read(service: AnyUuid, characteristic: AnyUuid): Promise<DataView>;
  subscribe(service: AnyUuid, characteristic: AnyUuid, callback: (data: DataView) => void): Promise<void>;
  write(service: AnyUuid, characteristic: AnyUuid, data: Uint8Array): Promise<void>;
}

export interface GattAdapter extends BleAdapter {
  /** Only look for the device with this name. */
  name: string | undefined;
  requestDevice(services: AnyUuid[]): Promise<GattDevice>;
}
