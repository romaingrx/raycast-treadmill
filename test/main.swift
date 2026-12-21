import Foundation

func check(_ ok: Bool, _ what: String) {
  if !ok {
    print("FAIL: \(what)")
    exit(1)
  }
}
func reading(_ bytes: [UInt8]) -> Reading? { Reading(Data(bytes)) }

// Captured from a WalkingPad Z3 standing still.
let idle = reading([0x84, 0x24] + [UInt8](repeating: 0, count: 15))!
check(idle.speed == 0 && idle.steps == 0, "idle")

// The same layout, moving: speed, distance (3), energy (5), time (2), steps (3).
let moving = reading([0x84, 0x24, 0xFA, 0, 0x70, 0x11, 0x01, 42, 0, 0, 0, 0, 0x58, 0x02, 0xE8, 0x03, 0])!
check(moving.speed == 2.5, "speed")
check(moving.metres == 70000, "metres")
check(moving.kcal == 42, "kcal")
check(moving.seconds == 600, "seconds")
check(moving.steps == 1000, "steps")

check(reading([0x84, 0x24, 0xFA, 0, 0x70])?.speed == 2.5, "a short packet keeps its speed")
check(reading([0x01, 0x00, 0, 0]) == nil, "a packet without speed is skipped")
check(speedRange(Data([0x64, 0, 0x58, 0x02, 0x0A, 0])) == 1.0...6.0, "range")
check(ControlCommand.setSpeed(4).data == Data([0x02, 0x90, 0x01]), "speed command")
check(ControlReply(Data([0x80, 0x08, 0x04]))?.succeeded == false, "a refused stop")
check(isTreadmill(Data([0x01, 0x01, 0x00])) && !isTreadmill(Data([0x01, 0x20, 0x00])), "a bike is not a treadmill")

check(Request("start") == .start(at: nil) && Request("start 2.5") == .start(at: 2.5), "start")
check(Request("speed") == nil && Request("speed fast") == nil && Request("start 2 3") == nil, "bad requests")
Task { @MainActor in
  await testBelt()
  print("ok")
  exit(0)
}
RunLoop.main.run()
