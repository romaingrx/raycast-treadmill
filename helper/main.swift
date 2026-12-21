// Keeps the Bluetooth connection, so that commands take effect at once.
// Usage: treadmill <socket> [<Bluetooth name>]
import Foundation

struct ErrorAnswer: Encodable { let error: String }

func answer(_ line: String, with controller: Controller) async -> Data {
  do {
    guard let request = Request(line) else { throw Failure("Unknown request: \(line)") }
    return try JSONEncoder().encode(await controller.handle(request))
  } catch {
    let message = error is CancellationError ? "Stopped" : error.localizedDescription
    return (try? JSONEncoder().encode(ErrorAnswer(error: message))) ?? Data()
  }
}

guard (2...3).contains(CommandLine.arguments.count) else {
  print("Usage: treadmill <socket> [<Bluetooth name>]")
  exit(2)
}
let socketPath = CommandLine.arguments[1]
let name = CommandLine.arguments.dropFirst(2).first

// Two commands can both find no helper and start one. The second one leaves.
let lock = open(socketPath + ".lock", O_CREAT | O_RDWR, 0o600)
guard flock(lock, LOCK_EX | LOCK_NB) == 0 else { exit(0) }

let controller = MainActor.assumeIsolated { Controller(connection: BluetoothConnection(name: name)) }
do {
  try LineServer(path: socketPath).serve { await answer($0, with: controller) }
} catch {
  print(error.localizedDescription)
  exit(1)
}
Task {
  try await controller.waitUntilIdle()
  exit(0)
}
RunLoop.main.run()
