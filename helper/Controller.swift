import Foundation

/// What a client can ask for, as one line of text such as `speed 3.5`.
enum Request: Equatable {
  /// The status, without connecting or keeping the helper alive.
  case peek
  case status
  case start(at: Double?)
  case stop
  case faster
  case slower
  case speed(Double)

  init?(_ line: String) {
    let words = line.split(separator: " ")
    let speed = words.count == 2 ? Double(words[1]) : nil
    switch (words.first, words.count, speed) {
    case ("peek", 1, _): self = .peek
    case ("status", 1, _): self = .status
    case ("start", 1, _): self = .start(at: nil)
    case ("start", 2, let speed?): self = .start(at: speed)
    case ("stop", 1, _): self = .stop
    case ("faster", 1, _): self = .faster
    case ("slower", 1, _): self = .slower
    case ("speed", 2, let speed?): self = .speed(speed)
    default: return nil
    }
  }
}

/// The JSON that answers every request but a failed one.
struct Snapshot: Encodable {
  let name: String?
  let reading: Reading
  /// The speed last asked for, in km/h.
  let target: Double?
  let minSpeed: Double
  let maxSpeed: Double
}

/// Runs requests on the treadmill, one after the other. A stop goes first.
@MainActor
final class Controller {
  private static let step = 0.5
  private static let idleLimit: TimeInterval = 120

  private typealias Job = Task<Void, Error>

  private let connection: any Connection
  private let treadmill: Treadmill
  private var jobs: [Job] = []
  private var stopping: Job?
  private var target: (speed: Double, setAt: Date)?
  private var lastActive = Date()

  init(connection: any Connection) {
    self.connection = connection
    treadmill = Treadmill(connection: connection)
  }

  func handle(_ request: Request) async throws -> Snapshot {
    if request != .peek { lastActive = Date() }
    switch request {
    case .peek: break
    case .status: try await connection.connect()
    case .stop: try await stop()
    case .start(let speed):
      try await run { status in
        try speed.map { try self.check($0, against: status.range) }
        try await self.treadmill.start()
        if let speed { try await self.setSpeed(speed) }
      }
    case .speed(let speed):
      try await run { status in
        try self.check(speed, against: status.range)
        try await self.setSpeed(speed)
      }
    case .faster: try await changeSpeed(by: Self.step)
    case .slower: try await changeSpeed(by: -Self.step)
    }
    return try snapshot()
  }

  /// Returns once the belt has stood still, with nobody asking, for a while: a
  /// treadmill takes one connection at a time, and its phone app may want it.
  func waitUntilIdle() async throws {
    while true {
      while Date().timeIntervalSince(lastActive) < Self.idleLimit {
        try await Task.sleep(for: .seconds(1))
        if connection.status?.moving == true { lastActive = Date() }
      }
      connection.disconnect()
      let left = Date()
      try await Task.sleep(for: .milliseconds(500))
      if lastActive < left { return }
    }
  }

  /// Drops every job but a stop. A second stop joins the first one.
  private func stop() async throws {
    for job in jobs where job != stopping { job.cancel() }
    target = nil
    if let stopping { return try await stopping.value }
    let job = enqueue { _ in try await self.treadmill.stop() }
    stopping = job
    defer { stopping = nil }
    do {
      try await job.value
    } catch {
      throw Failure("\(error.localizedDescription). Use the remote to stop.")
    }
  }

  private func run(_ work: @escaping @MainActor (Status) async throws -> Void) async throws {
    try await enqueue(work).value
  }

  /// Queues work for a connected treadmill, after the jobs that came before.
  private func enqueue(_ work: @escaping @MainActor (Status) async throws -> Void) -> Job {
    let earlier = jobs.last
    let job = Job {
      _ = await earlier?.result
      try Task.checkCancellation()
      try await connection.connect()
      try Task.checkCancellation()
      guard let status = connection.status else { throw Failure("Lost the connection to the treadmill") }
      try await work(status)
    }
    jobs.append(job)
    Task {
      _ = await job.result
      jobs.removeAll { $0 == job }
    }
    return job
  }

  private func changeSpeed(by step: Double) async throws {
    try await run { status in
      // The belt takes seconds to reach a speed, so a second quick press counts
      // from the speed asked for and not from the one reached so far.
      let recent = self.target.flatMap { Date().timeIntervalSince($0.setAt) < 10 ? $0.speed : nil }
      let speed = (recent ?? status.reading.speed) + step
      try await self.setSpeed(min(max(speed, status.range.lowerBound), status.range.upperBound))
    }
  }

  private func setSpeed(_ speed: Double) async throws {
    try await treadmill.setSpeed(speed)
    target = (speed, Date())
  }

  private func check(_ speed: Double, against range: ClosedRange<Double>) throws {
    guard range.contains(speed) else {
      throw Failure("Speed must be \(range.lowerBound) to \(range.upperBound) km/h")
    }
  }

  private func snapshot() throws -> Snapshot {
    guard let status = connection.status else { throw Failure("Not connected to a treadmill") }
    return Snapshot(
      name: status.name, reading: status.reading, target: target?.speed,
      minSpeed: status.range.lowerBound, maxSpeed: status.range.upperBound)
  }
}
