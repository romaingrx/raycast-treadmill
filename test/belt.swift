import Foundation

/// Behaves like a WalkingPad: it counts down before it moves and refuses to stop
/// meanwhile, and it refuses a stop, but not a pause, while the belt moves.
@MainActor
final class SimulatedPad: Connection {
  var connected = true
  var connectSeconds = 0.0
  var losesReplies = false
  private(set) var connects = 0
  private(set) var speed = 0.0
  private(set) var moved = false
  private var countdown: Task<Void, Error>?
  private var stillSince: Date? = Date()

  var status: Status? {
    guard connected else { return nil }
    let reading = Reading(ControlCommand.setSpeed(speed).data.withFlags)!
    return Status(name: nil, reading: reading, range: 1.0...6.0, stillSince: stillSince)
  }

  func connect() async throws {
    if connected { return }
    connects += 1
    try await Task.sleep(for: .seconds(connectSeconds))
    connected = true
  }

  func disconnect() { connected = false }

  func send(_ command: ControlCommand) async throws -> ControlResult {
    try Task.checkCancellation()
    let accepted = obey(command)
    try await Task.sleep(for: .milliseconds(losesReplies ? 1000 : 30))
    return losesReplies ? .unanswered : accepted ? .accepted : .refused
  }

  private func obey(_ command: ControlCommand) -> Bool {
    switch command {
    case .requestControl: return true
    case .start:
      countdown = Task {
        try await Task.sleep(for: .seconds(3))
        countdown = nil
        move(at: 1)
      }
      return true
    case .setSpeed(let kmh):
      guard speed > 0 else { return false }
      move(at: kmh)
      return true
    case .pause:
      guard countdown == nil, speed > 0 else { return false }
      Task {
        try await Task.sleep(for: .seconds(1))
        speed = 0
        stillSince = Date()
      }
      return true
    case .stop: return countdown == nil && speed == 0
    }
  }

  func move(at kmh: Double) {
    speed = kmh
    moved = true
    stillSince = nil
  }
}

extension Data {
  /// A speed command as the Treadmill Data packet for that speed.
  fileprivate var withFlags: Data { Data([0, 0]) + dropFirst() }
}

@MainActor
func testBelt() async {
  // Side by side, because they wait on a belt.
  async let a: Void = stopDuringCountdown()
  async let b: Void = repeatedStops()
  async let c: Void = stopWithLostReplies()
  async let d: Void = startStopStart()
  async let e: Void = quickSteps()
  _ = await (a, b, c, d, e)
}

@MainActor
private func stopDuringCountdown() async {
  let pad = SimulatedPad()
  let controller = Controller(connection: pad)
  let start = Task { try await controller.handle(.start(at: 4)) }
  try? await Task.sleep(for: .seconds(1))
  let stopped = try? await controller.handle(.stop)
  check(stopped?.reading.speed == 0, "a stop during the countdown succeeds")
  try? await Task.sleep(for: .seconds(4))
  check(pad.speed == 0, "the belt stays still after a stop during the countdown")
  check((try? await start.value) == nil, "the start gives way to the stop")
}

@MainActor
private func repeatedStops() async {
  let pad = SimulatedPad()
  pad.connected = false
  pad.connectSeconds = 2
  pad.move(at: 3)
  let controller = Controller(connection: pad)
  let began = Date()
  let stops = (0..<5).map { index in
    Task {
      try await Task.sleep(for: .milliseconds(500 * index))
      _ = try await controller.handle(.stop)
    }
  }
  for stop in stops { check((try? await stop.value) != nil, "every press of stop succeeds") }
  check(pad.speed == 0 && Date().timeIntervalSince(began) < 5, "pressing stop again does not delay it")
  check(pad.connects == 1, "pressing stop again does not connect again")
}

@MainActor
private func stopWithLostReplies() async {
  let pad = SimulatedPad()
  pad.losesReplies = true
  pad.move(at: 3)
  let stopped = try? await Controller(connection: pad).handle(.stop)
  check(stopped != nil && pad.speed == 0, "a stop works when replies get lost")
}

@MainActor
private func startStopStart() async {
  let pad = SimulatedPad()
  let controller = Controller(connection: pad)
  _ = try? await controller.handle(.start(at: 2.5))
  check(pad.speed == 2.5, "a start reaches its speed")
  let stop = Task { try await controller.handle(.stop) }
  try? await Task.sleep(for: .milliseconds(100))
  let queued = Task { try await controller.handle(.start(at: nil)) }
  try? await Task.sleep(for: .milliseconds(100))
  _ = try? await controller.handle(.stop)
  _ = try? await stop.value
  check((try? await queued.value) == nil && pad.speed == 0, "a second stop drops a start that waits")
  check((try? await controller.handle(.speed(3))) == nil, "a speed never starts a still belt")
}

@MainActor
private func quickSteps() async {
  let pad = SimulatedPad()
  pad.move(at: 5)
  let controller = Controller(connection: pad)
  async let first = try? controller.handle(.faster)
  async let second = try? controller.handle(.faster)
  async let third = try? controller.handle(.faster)
  _ = await (first, second, third)
  check(pad.speed == 6, "steps add up, to the top speed at most")
  check((try? await controller.handle(.speed(9))) == nil && pad.speed == 6, "a speed out of range is refused")
}
