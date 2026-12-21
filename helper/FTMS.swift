// The parts of the Fitness Machine Service (FTMS) that a treadmill needs:
// bytes in, typed values out. All numbers are little-endian.
import Foundation

extension Data {
  fileprivate func uint16(at offset: Int) -> Int {
    Int(self[startIndex + offset]) | Int(self[startIndex + offset + 1]) << 8
  }
}

/// One Treadmill Data notification.
struct Reading: Encodable, Equatable {
  /// In km/h.
  let speed: Double
  private(set) var metres = 0
  private(set) var kcal = 0
  private(set) var seconds = 0
  private(set) var steps = 0

  /// The optional fields, in the order of their flag bits and of their bytes.
  private static let fields: [(size: Int, read: ((inout Reading, Data, Int) -> Void)?)] = [
    (2, nil),  // Average speed
    (3, { $0.metres = $1.uint16(at: $2) | Int($1[$1.startIndex + $2 + 2]) << 16 }),
    (4, nil),  // Inclination
    (4, nil),  // Elevation
    (1, nil),  // Pace
    (1, nil),  // Average pace
    (5, { $0.kcal = $1.uint16(at: $2) == 0xFFFF ? 0 : $1.uint16(at: $2) }),  // 0xFFFF: not available
    (1, nil),  // Heart rate
    (1, nil),  // Metabolic equivalent
    (2, { $0.seconds = $1.uint16(at: $2) }),
    (2, nil),  // Remaining time
    (4, nil),  // Force and power
    (3, { $0.steps = $1.uint16(at: $2) }),  // KingSmith only: reserved in the standard
  ]

  init?(_ data: Data) {
    guard data.count >= 4 else { return nil }
    let flags = data.uint16(at: 0)
    // Bit 0 marks a packet that has no speed, with more data to follow.
    guard flags & 1 == 0 else { return nil }
    speed = Double(data.uint16(at: 2)) / 100

    var offset = 4
    for (index, field) in Self.fields.enumerated() where flags & (1 << (index + 1)) != 0 {
      guard offset + field.size <= data.count else { return }
      field.read?(&self, data, offset)
      offset += field.size
    }
  }
}

/// The Supported Speed Range, in km/h.
func speedRange(_ data: Data) -> ClosedRange<Double>? {
  guard data.count >= 4 else { return nil }
  let (low, high) = (Double(data.uint16(at: 0)) / 100, Double(data.uint16(at: 2)) / 100)
  return low <= high ? low...high : nil
}

/// Whether the advertised machine is a treadmill: bikes and rowers use this
/// service too. The first byte holds flags, the next two the machine types.
func isTreadmill(_ serviceData: Data) -> Bool {
  serviceData.count < 3 || serviceData.uint16(at: 1) & 1 == 1
}

enum ControlCommand {
  case requestControl
  case setSpeed(Double)
  case start
  case stop
  case pause

  var data: Data {
    switch self {
    case .requestControl: Data([0x00])
    case .setSpeed(let kmh):
      withUnsafeBytes(of: UInt16((kmh * 100).rounded()).littleEndian) { Data([0x02]) + $0 }
    case .start: Data([0x07])
    case .stop: Data([0x08, 0x01])
    case .pause: Data([0x08, 0x02])
    }
  }

  var opcode: UInt8 { data[0] }
}

/// The treadmill's answer to a control command.
struct ControlReply {
  let opcode: UInt8
  let succeeded: Bool

  init?(_ data: Data) {
    let bytes = [UInt8](data)
    guard bytes.count >= 3, bytes[0] == 0x80 else { return nil }
    opcode = bytes[1]
    succeeded = bytes[2] == 1
  }
}
