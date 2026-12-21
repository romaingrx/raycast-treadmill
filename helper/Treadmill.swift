import CoreBluetooth
import Foundation

struct Failure: Error { let message: String }

/// A treadmill that speaks the Bluetooth Fitness Machine Service (0x1826).
@MainActor
final class Treadmill: NSObject {
  private var central: CBCentralManager?
  private var pad: CBPeripheral?
  private var characteristics: [String: CBCharacteristic] = [:]
  private var subscribed: Set<String> = []
  private var reply: [UInt8]?
  private(set) var ready = false
  private(set) var name: String?
  private(set) var reading: Reading?
  private(set) var range = 1.0...6.0

  var moving: Bool { (reading?.speed ?? 0) > 0 }

  /// Polls until the condition holds. False on a timeout.
  private func wait(_ seconds: Double, until done: () -> Bool) async throws -> Bool {
    let end = Date().addingTimeInterval(seconds)
    while !done() {
      if Date() > end { return false }
      try await Task.sleep(nanoseconds: 50_000_000)
    }
    return true
  }

  func connect() async throws {
    if ready { return }
    drop()
    if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
    let central = central!
    // Long enough for the person to answer the permission prompt.
    _ = try await wait(30) { ![.unknown, .resetting].contains(central.state) }
    switch central.state {
    case .poweredOn: break
    case .unauthorized:
      throw Failure(message: "Allow Bluetooth for Raycast in System Settings > Privacy & Security")
    case .poweredOff: throw Failure(message: "Bluetooth is off")
    default: throw Failure(message: "Bluetooth is not ready. Did macOS ask to allow it?")
    }
    do {
      central.scanForPeripherals(withServices: nil)
      guard try await wait(25, until: { characteristics["2AD9"] != nil }) else {
        throw Failure(message: "No treadmill found. Is it on, and is its phone app closed?")
      }
      // KingSmith firmware loses subscriptions that arrive close together, and
      // wants the control point last.
      for (id, pause) in [("2ACD", 100), ("2ADA", 200), ("2AD9", 100)] {
        guard let c = characteristics[id] else {
          if id == "2ADA" { continue }
          throw Failure(message: "This treadmill cannot be controlled over Bluetooth")
        }
        pad?.setNotifyValue(true, for: c)
        guard try await wait(3, until: { subscribed.contains(id) }) else {
          throw Failure(message: "The treadmill did not answer")
        }
        try await Task.sleep(nanoseconds: UInt64(pause) * 1_000_000)
      }
      guard try await wait(3, until: { reading != nil }) else {
        throw Failure(message: "The treadmill sent no data")
      }
      ready = true
    } catch {
      drop()
      throw error
    }
  }

  func drop() {
    central?.stopScan()
    if let pad { central?.cancelPeripheralConnection(pad) }
    forget()
  }

  private func forget() {
    pad = nil
    ready = false
    reading = nil
    characteristics = [:]
    subscribed = []
  }

  /// Sends one control point command. True when the treadmill reports success.
  private func send(_ bytes: [UInt8]) async throws -> Bool {
    guard let pad, let control = characteristics["2AD9"] else {
      throw Failure(message: "Lost the connection to the treadmill")
    }
    reply = nil
    pad.writeValue(Data(bytes), for: control, type: .withResponse)
    // A reply is 0x80, the command it answers, then the result.
    let answered = try await wait(3) { (reply?.count ?? 0) >= 3 && reply?[1] == bytes[0] }
    return answered && reply?[2] == 1
  }

  func start() async throws {
    if moving { return }
    _ = try await send(Command.requestControl)
    // Replies get lost, so the belt itself is the proof. Pads count down first,
    // and KingSmith's drop the link when a speed arrives before the belt moves.
    _ = try await send(Command.start)
    guard try await wait(15, until: { moving }) else { throw Failure(message: "The belt did not start") }
  }

  func set(_ kmh: Double) async throws {
    guard moving else { throw Failure(message: "The belt is not running") }
    _ = try await send(Command.requestControl)
    guard try await send(Command.speed(kmh)) else { throw Failure(message: "The treadmill refused that speed") }
  }

  /// Some KingSmith pads refuse a stop while the belt moves: pause, then stop.
  /// The countdown refuses both, so keep asking until the belt stands still.
  func stop() async throws {
    _ = try await send(Command.requestControl)
    let end = Date().addingTimeInterval(25)
    while Date() < end {
      if try await !send(Command.pause) { _ = try await send(Command.stop) }
      // Watch for a moment longer: during the countdown the speed is still zero.
      if try await wait(8, until: { !moving }) {
        try await Task.sleep(nanoseconds: 1_000_000_000)
        if !moving {
          _ = try await send(Command.stop)
          return
        }
      }
    }
    throw Failure(message: "The belt did NOT stop. Use the remote.")
  }
}

// CoreBluetooth calls these on the main queue, which is the main actor.
extension Treadmill: @preconcurrency CBCentralManagerDelegate, @preconcurrency CBPeripheralDelegate {
  func centralManagerDidUpdateState(_ c: CBCentralManager) {
    if c.state != .poweredOn { forget() }
  }
  func centralManager(
    _ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any], rssi: NSNumber
  ) {
    let service = CBUUID(string: "1826")
    guard pad == nil, (ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID])?.contains(service) == true else { return }
    // Bikes and rowers use this service too. Bit 0 of the type is "treadmill".
    if let type = (ad[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data])?[service], type.count >= 2 {
      guard [UInt8](type)[1] & 1 == 1 else { return }
    }
    pad = p
    name = ad[CBAdvertisementDataLocalNameKey] as? String ?? p.name
    p.delegate = self
    c.stopScan()
    c.connect(p)
  }
  func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
    p.discoverServices([CBUUID(string: "1826")])
  }
  func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
    if p == pad { forget() }
  }
  func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
    if p == pad { forget() }
  }
  func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
    p.services?.forEach { p.discoverCharacteristics(nil, for: $0) }
  }
  func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
    for c in s.characteristics ?? [] {
      if c.uuid.uuidString == "2AD4" { p.readValue(for: c) }
      characteristics[c.uuid.uuidString] = c
    }
  }
  func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
    if c.isNotifying { subscribed.insert(c.uuid.uuidString) }
  }
  func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
    guard let data = c.value else { return }
    switch c.uuid.uuidString {
    case "2ACD": reading = Reading(data) ?? reading
    case "2AD4": range = speedRange(data) ?? range
    case "2AD9": reply = [UInt8](data)
    default: break
    }
  }
}
