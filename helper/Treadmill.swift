import Foundation

struct Failure: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

struct Status {
  let name: String?
  let reading: Reading
  let range: ClosedRange<Double>
  /// Since when every reading says zero. Nil while the belt moves, and when the
  /// last reading is too old to trust.
  let stillSince: Date?

  var moving: Bool { reading.speed > 0 }
}

/// A connection to a treadmill. Tests use a simulated one.
@MainActor
protocol Connection: AnyObject {
  /// Nil unless connected.
  var status: Status? { get }
  func connect() async throws
  func disconnect()
  func send(_ command: ControlCommand) async throws -> ControlResult
}

enum ControlResult { case accepted, refused, unanswered }

/// How to move a belt safely with commands that can be refused or get lost.
@MainActor
struct Treadmill {
  let connection: any Connection

  /// Longer than a pad counts down before its belt moves.
  private static let countdown: TimeInterval = 5

  private var moving: Bool { connection.status?.moving == true }

  func start() async throws {
    if moving { return }
    _ = try await connection.send(.requestControl)
    // Replies get lost, so the belt itself is the proof.
    _ = try await connection.send(.start)
    guard try await wait(15, until: { moving }) else { throw Failure("The belt did not start") }
  }

  func setSpeed(_ kmh: Double) async throws {
    if try await sendSpeed(kmh) == .accepted { return }
    _ = try await connection.send(.requestControl)
    if try await sendSpeed(kmh) == .refused { throw Failure("The treadmill refused that speed") }
  }

  /// Returns only when the belt stands still for sure. Pads refuse a stop while
  /// the belt moves, so pause first. They refuse both during the countdown, when
  /// the speed is still zero, so zero alone proves nothing.
  func stop() async throws {
    let asked = Date()
    while Date().timeIntervalSince(asked) < 30 {
      if try await halt() == .accepted {
        guard try await wait(8, until: { still(for: 1, after: asked) }) else { continue }
        _ = try await connection.send(.stop)  // Ends a paused session.
        return
      }
      if still(for: Self.countdown, after: asked) { return }
      try await Task.sleep(for: .milliseconds(200))
    }
    throw Failure("The belt did NOT stop")
  }

  private func halt() async throws -> ControlResult {
    if try await connection.send(.pause) == .accepted { return .accepted }
    _ = try await connection.send(.requestControl)
    return try await connection.send(.stop)
  }

  /// KingSmith pads drop the connection when a speed arrives at a still belt.
  private func sendSpeed(_ kmh: Double) async throws -> ControlResult {
    guard moving else { throw Failure("The belt is not running") }
    return try await connection.send(.setSpeed(kmh))
  }

  private func still(for seconds: TimeInterval, after start: Date) -> Bool {
    guard let since = connection.status?.stillSince else { return false }
    return Date().timeIntervalSince(max(since, start)) >= seconds
  }
}

/// Polls until the condition holds. False on a timeout.
@MainActor
func wait(_ seconds: TimeInterval, until done: () -> Bool) async throws -> Bool {
  let deadline = Date().addingTimeInterval(seconds)
  while !done() {
    if Date() > deadline { return false }
    try await Task.sleep(for: .milliseconds(50))
  }
  return true
}
