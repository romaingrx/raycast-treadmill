import Foundation

/// A Unix socket where each client sends one line and gets one line back.
struct LineServer {
  private let listener: Int32

  init(path: String) throws {
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    guard path.utf8.count < MemoryLayout.size(ofValue: address.sun_path) else {
      throw Failure("The socket path is too long")
    }
    withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: path.utf8) }

    signal(SIGPIPE, SIG_IGN)  // A client may leave before its answer.
    unlink(path)
    umask(0o177)  // Only this user may move the belt.
    listener = socket(AF_UNIX, SOCK_STREAM, 0)
    let bound = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        bind(listener, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
      }
    }
    guard bound == 0, listen(listener, 16) == 0 else { throw Failure("Cannot listen on \(path)") }
  }

  func serve(_ answer: @escaping @Sendable (String) async -> Data) {
    Thread.detachNewThread { [listener] in
      while true {
        let client = accept(listener, nil, nil)
        guard client >= 0 else {
          sleep(1)  // Out of file descriptors, most likely.
          continue
        }
        Thread.detachNewThread {
          let file = FileHandle(fileDescriptor: client, closeOnDealloc: true)
          let line = String(decoding: file.availableData, as: UTF8.self)
          Task {
            let data = await answer(line.trimmingCharacters(in: .whitespacesAndNewlines))
            try? file.write(contentsOf: data + Data("\n".utf8))
            try? file.close()
          }
        }
      }
    }
  }
}
