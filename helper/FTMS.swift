import Foundation

/// One Treadmill Data notification (characteristic 0x2ACD).
struct Reading: Encodable, Equatable {
  var speed = 0.0  // km/h
  var metres = 0
  var kcal = 0
  var seconds = 0
  var steps = 0

  init?(_ data: Data) {
    let b = [UInt8](data)
    guard b.count >= 4 else { return nil }
    let flags = Int(b[0]) | Int(b[1]) << 8
    // Bit 0 set means "more data follows" and that this packet has no speed.
    guard flags & 1 == 0 else { return nil }
    speed = Double(Int(b[2]) | Int(b[3]) << 8) / 100

    // Then one field per flag, in bit order. Bit 13 is KingSmith's step
    // counter: it is reserved in the standard, so other pads leave it at zero.
    let sizes = [1: 2, 2: 3, 3: 4, 4: 4, 5: 1, 6: 1, 7: 5, 8: 1, 9: 1, 10: 2, 11: 2, 12: 3, 13: 3]
    var at = 4
    for bit in 1...13 where flags & (1 << bit) != 0 {
      let size = sizes[bit]!
      guard at + size <= b.count else { return }
      let u16 = size >= 2 ? Int(b[at]) | Int(b[at + 1]) << 8 : 0
      switch bit {
      case 2: metres = u16 | Int(b[at + 2]) << 16
      case 7: kcal = u16 == 0xFFFF ? 0 : u16
      case 10: seconds = u16
      case 13: steps = u16
      default: break
      }
      at += size
    }
  }
}

/// Supported Speed Range (characteristic 0x2AD4), in km/h.
func speedRange(_ data: Data) -> ClosedRange<Double>? {
  let b = [UInt8](data)
  guard b.count >= 4 else { return nil }
  let low = Double(Int(b[0]) | Int(b[1]) << 8) / 100
  let high = Double(Int(b[2]) | Int(b[3]) << 8) / 100
  return low <= high ? low...high : nil
}

/// Control point (characteristic 0x2AD9) commands.
enum Command {
  static let requestControl: [UInt8] = [0x00]
  static let start: [UInt8] = [0x07]
  static let stop: [UInt8] = [0x08, 0x01]
  static let pause: [UInt8] = [0x08, 0x02]
  static func speed(_ kmh: Double) -> [UInt8] {
    let raw = UInt16((kmh * 100).rounded())
    return [0x02, UInt8(raw & 0xFF), UInt8(raw >> 8)]
  }
}
