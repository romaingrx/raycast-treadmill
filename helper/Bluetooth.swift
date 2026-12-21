import CoreBluetooth
import Foundation

private enum Characteristic: String {
  case treadmillData = "2ACD"
  case speedRange = "2AD4"
  case controlPoint = "2AD9"
}

/// Everything known about one connection. It goes away as a whole with it.
private struct Link {
  let peripheral: CBPeripheral
  let name: String?
  var characteristics: [Characteristic: CBCharacteristic] = [:]
  var subscribed: Set<Characteristic> = []
  var reply: ControlReply?
  var reading: Reading?
  var readAt = Date.distantPast
  var stillSince: Date?
  var range = 1.0...6.0
  var ready = false
}

/// Talks to a treadmill over the Bluetooth Fitness Machine Service.
@MainActor
final class BluetoothConnection: NSObject, Connection {
  private static let service = CBUUID(string: "1826")
  private lazy var central = CBCentralManager(delegate: self, queue: .main)
  private let wantedName: String?
  private var link: Link?
  private var connecting: Task<Void, Error>?

  /// Takes the first treadmill it finds, unless it is given a name.
  init(name: String?) { wantedName = name }

  var status: Status? {
    guard let link, link.ready, let reading = link.reading else { return nil }
    let fresh = Date().timeIntervalSince(link.readAt) < 2
    return Status(
      name: link.name, reading: reading, range: link.range, stillSince: fresh ? link.stillSince : nil)
  }

  /// Everyone who waits shares one attempt, and nobody's cancellation ends it.
  func connect() async throws {
    if status != nil { return }
    let attempt = connecting ?? Task {
      defer { connecting = nil }
      try await establish()
    }
    connecting = attempt
    try await attempt.value
  }

  private func establish() async throws {
    disconnect()
    try await waitForBluetooth()
    do {
      scan()
      guard try await wait(25, until: { link?.characteristics[.controlPoint] != nil }) else {
        throw Failure("No treadmill found. Is it on, and is its phone app closed?")
      }
      // KingSmith firmware loses subscriptions that arrive close together, and
      // wants the control point last.
      for characteristic in [Characteristic.treadmillData, .controlPoint] {
        try await subscribe(to: characteristic)
        try await Task.sleep(for: .milliseconds(200))
      }
      guard try await wait(3, until: { link?.reading != nil }) else {
        throw Failure("The treadmill sent no data")
      }
      link?.ready = true
    } catch {
      disconnect()
      throw error
    }
  }

  private func scan() { central.scanForPeripherals(withServices: nil) }

  func disconnect() {
    central.stopScan()
    if let link { central.cancelPeripheralConnection(link.peripheral) }
    link = nil
  }

  private func waitForBluetooth() async throws {
    // Long enough for the person to answer the permission prompt.
    _ = try await wait(30) { ![.unknown, .resetting].contains(central.state) }
    switch central.state {
    case .poweredOn: return
    case .poweredOff: throw Failure("Bluetooth is off")
    case .unauthorized: throw Failure("Allow Bluetooth for Raycast in System Settings > Privacy & Security")
    default: throw Failure("Bluetooth is not ready. Did macOS ask to allow it?")
    }
  }

  private func subscribe(to characteristic: Characteristic) async throws {
    guard let link, let target = link.characteristics[characteristic] else {
      throw Failure("This treadmill cannot be controlled over Bluetooth")
    }
    link.peripheral.setNotifyValue(true, for: target)
    guard try await wait(3, until: { self.link?.subscribed.contains(characteristic) == true }) else {
      throw Failure("The treadmill did not answer")
    }
  }

  func send(_ command: ControlCommand) async throws -> ControlResult {
    try Task.checkCancellation()
    guard let link, let controlPoint = link.characteristics[.controlPoint] else {
      throw Failure("Lost the connection to the treadmill")
    }
    self.link?.reply = nil
    link.peripheral.writeValue(command.data, for: controlPoint, type: .withResponse)
    _ = try await wait(1) { self.link?.reply?.opcode == command.opcode }
    guard let reply = self.link?.reply, reply.opcode == command.opcode else { return .unanswered }
    return reply.succeeded ? .accepted : .refused
  }

  private func received(_ reading: Reading) {
    let stillSince = link?.stillSince ?? Date()
    link?.reading = reading
    link?.readAt = Date()
    link?.stillSince = reading.speed > 0 ? nil : stillSince
  }

  private func lost(_ peripheral: CBPeripheral) {
    guard peripheral == link?.peripheral else { return }
    link = nil
    if connecting != nil { scan() }
  }
}

// CoreBluetooth calls these on the main queue, which is the main actor.
extension BluetoothConnection: @preconcurrency CBCentralManagerDelegate {
  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    if central.state != .poweredOn { link = nil }
  }

  func centralManager(
    _ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber
  ) {
    let services = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
    let machine = (advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data])?[Self.service]
    guard link == nil, services.contains(Self.service), machine.map(isTreadmill) ?? true else { return }
    let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name
    guard wantedName == nil || name == wantedName else { return }
    link = Link(peripheral: peripheral, name: name)
    peripheral.delegate = self
    central.stopScan()
    central.connect(peripheral)
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    peripheral.discoverServices([Self.service])
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    lost(peripheral)
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    lost(peripheral)
  }
}

extension BluetoothConnection: @preconcurrency CBPeripheralDelegate {
  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    peripheral.services?.forEach { peripheral.discoverCharacteristics(nil, for: $0) }
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    for found in service.characteristics ?? [] {
      guard let characteristic = Characteristic(rawValue: found.uuid.uuidString) else { continue }
      link?.characteristics[characteristic] = found
      if characteristic == .speedRange { peripheral.readValue(for: found) }
    }
  }

  func peripheral(
    _ peripheral: CBPeripheral, didUpdateNotificationStateFor updated: CBCharacteristic, error: Error?
  ) {
    guard updated.isNotifying, let characteristic = Characteristic(rawValue: updated.uuid.uuidString) else { return }
    link?.subscribed.insert(characteristic)
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor updated: CBCharacteristic, error: Error?) {
    guard let data = updated.value else { return }
    switch Characteristic(rawValue: updated.uuid.uuidString) {
    case .treadmillData: if let reading = Reading(data) { received(reading) }
    case .speedRange: if let range = speedRange(data) { link?.range = range }
    case .controlPoint: if let reply = ControlReply(data) { link?.reply = reply }
    case nil: break
    }
  }
}
