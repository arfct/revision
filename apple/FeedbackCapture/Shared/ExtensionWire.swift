import Foundation

/// What the app and its native messaging helper agree on: who may connect, where, and how
/// a message is framed. Chrome's own framing is used on both sides of the helper: the
/// length in 4 bytes, in the computer's byte order, then that much JSON.
enum ExtensionWire {
    static let hostName = "com.artifact.revision"
    /// From the store item's public key, extension/store-key.txt.
    static let extensionID = "bhkhmipagponeoimbacjnlipifnkifob"
    static let origin = "chrome-extension://\(extensionID)/"
    /// Chrome's limit for a message from a host. It is kept in both directions.
    static let maxBytes = 1024 * 1024

    static var support: URL { FileManager.default.homeDirectoryForCurrentUser.appending(path: "Library/Application Support", directoryHint: .isDirectory) }

    /// A short name, because a socket's path holds 103 bytes.
    static func socket(in support: URL) -> URL { support.appending(path: "Revision/Link/s") }

    enum Failure: Error { case tooLarge, cutShort, closed }

    /// One message, or nil when the other side has closed.
    static func read(_ descriptor: Int32) throws(Failure) -> Data? {
        guard let head = try bytes(descriptor, 4) else { return nil }
        let length = Int(head.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) })
        guard length <= maxBytes else { throw .tooLarge }
        guard length > 0 else { return Data() }
        guard let body = try bytes(descriptor, length) else { throw .cutShort }
        return body
    }

    static func write(_ message: Data, to descriptor: Int32) throws(Failure) {
        guard message.count <= maxBytes else { throw .tooLarge }
        let frame = withUnsafeBytes(of: UInt32(message.count)) { Data($0) } + message
        var sent = 0
        while sent < frame.count {
            let count = frame.withUnsafeBytes { Darwin.write(descriptor, $0.baseAddress! + sent, frame.count - sent) }
            if count < 0, errno == EINTR { continue }
            guard count > 0 else { throw .closed }
            sent += count
        }
    }

    /// Exactly `count` bytes, or nil when there is nothing more.
    private static func bytes(_ descriptor: Int32, _ count: Int) throws(Failure) -> Data? {
        var data = Data(count: count)
        var got = 0
        while got < count {
            let read = data.withUnsafeMutableBytes { Darwin.read(descriptor, $0.baseAddress! + got, count - got) }
            if read < 0, errno == EINTR { continue }
            guard read > 0 else {
                if got == 0 { return nil }
                throw .cutShort
            }
            got += read
        }
        return data
    }

    // MARK: The socket

    /// A new socket and its address, given to `use`. Nil when that fails or the path is too long for one.
    static func open(_ path: String, _ use: (Int32, UnsafePointer<sockaddr>, socklen_t) -> Int32) -> Int32? {
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        guard path.utf8.count < MemoryLayout.size(ofValue: address.sun_path) else { return nil }
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: path.utf8) }
        let descriptor = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard descriptor >= 0 else { return nil }
        _ = fcntl(descriptor, F_SETFD, FD_CLOEXEC)
        let result = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { use(descriptor, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard result == 0 else { close(descriptor); return nil }
        return descriptor
    }

    /// Whether the program at the other end runs as this user.
    static func isOwn(_ descriptor: Int32) -> Bool {
        var user = uid_t(), group = gid_t()
        return getpeereid(descriptor, &user, &group) == 0 && user == getuid()
    }
}
