// Keeps the Bluetooth connection, so that commands take effect at once.
//
// Usage: treadmill <socket>
//
// Each client connects to the Unix socket, sends one line and gets one line of
// JSON back. The helper leaves when the belt has stood still for a while: a
// treadmill takes one connection at a time, and its phone app may want it.
import Foundation

let idleSeconds = 120.0
let step = 0.5

struct Answer: Encodable {
  var error: String?
  var name: String?
  var reading: Reading?
  var target: Double?
  var minSpeed: Double?
  var maxSpeed: Double?
}

@MainActor
final class Server {
  let treadmill = Treadmill()
  private var jobs: [Task<Void, Error>] = []
  // The speed last asked for. The belt takes seconds to get there, so a second
  // quick "faster" counts from this and not from the speed reached so far.
  private var target: (speed: Double, at: Date)?
  private var lastActive = Date()

  func answer(_ line: String) async -> Answer {
    let words = line.split(separator: " ").map(String.init)
    let verb = words.first ?? ""
    let value = words.count > 1 ? Double(words[1]) : nil
    if verb != "peek" { lastActive = Date() }
    do {
      switch verb {
      case "peek": break  // Looks, without connecting or keeping the helper alive.
      case "status":
        if !treadmill.ready { try await inTurn { try await self.treadmill.connect() } }
      case "stop":
        // Never waits its turn behind a start or a speed.
        let dropped = jobs
        dropped.forEach { $0.cancel() }
        target = nil
        let stop = Task {
          for job in dropped { _ = try? await job.value }
          try await self.treadmill.connect()
          try await self.treadmill.stop()
        }
        jobs = [stop]
        try await stop.value
      case "start":
        try await inTurn {
          try await self.treadmill.connect()
          if let value { try self.check(value) }
          try await self.treadmill.start()
          if let value { try await self.change(to: value) }
        }
      case "speed":
        guard let value else { throw Failure(message: "Give a speed in km/h") }
        try await inTurn {
          try await self.treadmill.connect()
          try self.check(value)
          try await self.change(to: value)
        }
      case "faster", "slower":
        try await inTurn {
          try await self.treadmill.connect()
          var from = self.treadmill.reading?.speed ?? 0
          if let target = self.target, Date().timeIntervalSince(target.at) < 10 { from = target.speed }
          let range = self.treadmill.range
          let next = from + (verb == "faster" ? step : -step)
          try await self.change(to: min(max(next, range.lowerBound), range.upperBound))
        }
      default: throw Failure(message: "Unknown command: \(verb)")
      }
      return state()
    } catch let failure as Failure {
      return state(error: failure.message)
    } catch is CancellationError {
      return state(error: "Stopped")
    } catch {
      return state(error: error.localizedDescription)
    }
  }

  private func inTurn(_ work: @escaping @MainActor () async throws -> Void) async throws {
    let previous = jobs
    let next = Task {
      for job in previous { _ = try? await job.value }
      try Task.checkCancellation()
      try await work()
    }
    jobs.append(next)
    defer { jobs.removeAll { $0 == next } }
    try await next.value
  }

  private func check(_ speed: Double) throws {
    let range = treadmill.range
    guard range.contains(speed) else {
      throw Failure(message: "Speed must be \(range.lowerBound) to \(range.upperBound) km/h")
    }
  }

  private func change(to speed: Double) async throws {
    try await treadmill.set(speed)
    target = (speed, Date())
  }

  private func state(error: String? = nil) -> Answer {
    Answer(
      error: error, name: treadmill.name, reading: treadmill.reading, target: target?.speed,
      minSpeed: treadmill.range.lowerBound, maxSpeed: treadmill.range.upperBound)
  }

  func leaveWhenIdle() async {
    var since = Date()
    while true {
      try? await Task.sleep(nanoseconds: 1_000_000_000)
      if treadmill.moving || lastActive > since { since = Date() }
      if Date().timeIntervalSince(since) > idleSeconds {
        treadmill.drop()
        try? await Task.sleep(nanoseconds: 500_000_000)
        exit(0)
      }
    }
  }
}

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data((message + "\n").utf8))
  exit(1)
}

guard CommandLine.arguments.count == 2 else { fail("Usage: treadmill <socket>") }
let path = CommandLine.arguments[1]
signal(SIGPIPE, SIG_IGN)

// Two commands can both find no helper and start one. The second one leaves.
let lock = open(path + ".lock", O_CREAT | O_RDWR, 0o600)
guard flock(lock, LOCK_EX | LOCK_NB) == 0 else { exit(0) }

var address = sockaddr_un()
address.sun_family = sa_family_t(AF_UNIX)
guard path.utf8.count < MemoryLayout.size(ofValue: address.sun_path) else { fail("The socket path is too long") }
withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: path.utf8) }
unlink(path)
umask(0o177)  // Only this user may move the belt.
let listener = socket(AF_UNIX, SOCK_STREAM, 0)
let bound = withUnsafePointer(to: &address) {
  $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
    bind(listener, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
  }
}
guard bound == 0, listen(listener, 16) == 0 else { fail("Cannot listen on \(path)") }

let server = MainActor.assumeIsolated { Server() }
Thread.detachNewThread {
  while true {
    let client = accept(listener, nil, nil)
    guard client >= 0 else { continue }
    Thread.detachNewThread {
      let file = FileHandle(fileDescriptor: client, closeOnDealloc: true)
      let line = String(decoding: file.availableData, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
      Task { @MainActor in
        let answer = await server.answer(line)
        if let json = try? JSONEncoder().encode(answer) { try? file.write(contentsOf: json + Data("\n".utf8)) }
        try? file.close()
      }
    }
  }
}
Task { await server.leaveWhenIdle() }
RunLoop.main.run()
