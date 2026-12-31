import AppKit

/// The app's end of the direct connection with the Chrome extension: a socket only this user
/// can reach. The helper in the bundle joins it to Chrome's native messaging, one connection
/// for each browser profile.
@MainActor @Observable
final class ExtensionLink {
    struct Connection {
        /// The browser that started the helper.
        var browser: String?
        /// The extension's version, once it has said hello.
        var version: String?
        /// The copy of the extension that last said which keys open it.
        var sender: String?
    }

    let desk: HandoffDesk
    var connections: [Int32: Connection] = [:] {
        didSet { desk.browsers = connections.values.filter { $0.version != nil }.map(\.browser) }
    }
    /// The version of the extension's copy on disk, which an older one reloads into.
    @ObservationIgnored var bundled: () -> String? = { nil }
    @ObservationIgnored private var opening: Task<Void, Never>?

    /// More browser profiles than anyone has open. Further ones are turned away.
    static let maxConnections = 32

    init(desk: HandoffDesk) { self.desk = desk }

    /// Listens while the app runs. When another copy of the app has the socket, it waits for that one to quit.
    func start(support: URL = ExtensionWire.support) {
        opening?.cancel()
        opening = Task { [weak self] in
            while !Task.isCancelled {
                if let listener = Self.listen(at: ExtensionWire.socket(in: support)) {
                    self?.accept(on: listener)
                    return
                }
                try? await Task.sleep(for: .seconds(5))
            }
        }
    }

    /// Nil when another program answers there, or the folder isn't only this user's.
    static func listen(at socket: URL) -> Int32? {
        let folder = socket.deletingLastPathComponent().path
        try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        var info = stat()
        guard lstat(folder, &info) == 0, info.st_mode & S_IFMT == S_IFDIR, info.st_uid == getuid(), chmod(folder, 0o700) == 0 else {
            log.error("extension link: \(folder, privacy: .public) isn't this user's folder")
            return nil
        }
        if let other = ExtensionWire.open(socket.path, connect) {
            close(other)
            return nil
        }
        // Nobody answers, so what is there was left by a copy that has quit.
        unlink(socket.path)
        guard let listener = ExtensionWire.open(socket.path, { bind($0, $1, $2) == 0 ? Darwin.listen($0, 8) : -1 }) else {
            log.error("extension link: can't listen, error \(errno, privacy: .public)")
            return nil
        }
        return listener
    }

    private func accept(on listener: Int32) {
        Thread.detachNewThread {
            while true {
                let descriptor = Darwin.accept(listener, nil, nil)
                guard descriptor >= 0 else {
                    if errno == EINTR || errno == ECONNABORTED { continue }
                    log.error("extension link: stopped, error \(errno, privacy: .public)")
                    return
                }
                guard ExtensionWire.isOwn(descriptor) else { close(descriptor); continue }
                // A browser that stops reading must not hold a thread, or end the app with a signal.
                var on: Int32 = 1, patience = timeval(tv_sec: 5, tv_usec: 0)
                setsockopt(descriptor, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
                setsockopt(descriptor, SOL_SOCKET, SO_SNDTIMEO, &patience, socklen_t(MemoryLayout<timeval>.size))
                Thread.detachNewThread { self.serve(descriptor) }
            }
        }
    }

    /// Reads one connection until either side ends it, or it sends something that isn't a request.
    nonisolated private func serve(_ descriptor: Int32) {
        let browser = Self.browser(of: descriptor)
        let taken = onMain { link in
            guard link.connections.count < Self.maxConnections else { return false }
            link.connections[descriptor] = Connection(browser: browser)
            return true
        }
        if taken {
            while let message = try? ExtensionWire.read(descriptor),
                  let reply = onMain({ $0.reply(to: message, on: descriptor) }),
                  (try? ExtensionWire.write(reply, to: descriptor)) != nil {}
            onMain { $0.ended(descriptor) }
        }
        close(descriptor)
    }

    nonisolated private func onMain<T: Sendable>(_ work: @MainActor @Sendable (ExtensionLink) -> T) -> T {
        DispatchQueue.main.sync { MainActor.assumeIsolated { work(self) } }
    }

    private func ended(_ descriptor: Int32) {
        // Its keys are no longer the extension's.
        if let sender = connections.removeValue(forKey: descriptor)?.sender { desk.onShortcut?(ExtensionShortcut(keys: "", sender: sender)) }
    }

    /// The answer to `{ id, method, path, body }`, as `{ id, status, body }`. Nil for anything else.
    func reply(to message: Data, on descriptor: Int32) -> Data? {
        guard let request = try? JSONSerialization.jsonObject(with: message) as? [String: Any],
              let id = request["id"] as? Int, let method = request["method"] as? String, let path = request["path"] as? String else { return nil }
        let body = request["body"] as? [String: Any] ?? [:]
        let reply = path == "/hello" ? hello(body, on: descriptor) : desk.answer(method, path, body)
        if body["kind"] as? String == "shortcut", reply.status < 300 { connections[descriptor]?.sender = body["sender"] as? String }
        return try? JSONSerialization.data(withJSONObject: ["id": id, "status": reply.status, "body": reply.body])
    }

    private func hello(_ body: [String: Any], on descriptor: Int32) -> HandoffDesk.Reply {
        guard let version = body["version"] as? String, version.count <= 32 else { return HandoffDesk.bad }
        connections[descriptor]?.version = version
        log.info("extension \(version, privacy: .public) connected from \(self.connections[descriptor]?.browser ?? "-", privacy: .public)")
        var answer: [String: Any] = ["capabilities": ["handoff", "shortcut"]]
        answer["app"] = Bundle.main.infoDictionary?["CFBundleShortVersionString"]
        answer["bundled"] = bundled()
        return (200, answer)
    }

    /// The bundle id of the browser that started the helper at the other end.
    nonisolated private static func browser(of descriptor: Int32) -> String? {
        var helper = pid_t(), size = socklen_t(MemoryLayout<pid_t>.size)
        var info = proc_bsdinfo()
        guard getsockopt(descriptor, SOL_LOCAL, LOCAL_PEERPID, &helper, &size) == 0,
              proc_pidinfo(helper, PROC_PIDTBSDINFO, 0, &info, Int32(MemoryLayout<proc_bsdinfo>.size)) > 0 else { return nil }
        return NSRunningApplication(processIdentifier: pid_t(info.pbi_ppid))?.bundleIdentifier
    }
}
