import Foundation
import Revision

/// What this app and the browser extension leave for each other: a page the extension can't
/// capture, and a page's context this app can't read. A connected extension uses the desk,
/// any other the local relay. The extension picks one, so nothing arrives twice.
@MainActor
final class Handoffs {
    let relay: LocalRelay
    let desk = HandoffDesk()
    private var waiting: Task<Void, Never>?
    private var asking: Task<Void, Never>?
    private var listening: Task<Void, Never>?

    init(relay: LocalRelay) { self.relay = relay }

    struct Capture: Decodable, Sendable {
        var id: String
        var context: ReportEnvelope.Context?
    }

    private struct Request: Decodable {
        var id: String
        var state: String?
        var answer: PageContext?
    }

    /// `{ "handoff": ... }`, or a list of them, or neither when the wait ran out.
    private struct Answer<Handoff: Decodable>: Decodable {
        var handoff: Handoff?
        var handoffs: [Handoff]?
        var first: Handoff? { handoff ?? handoffs?.first }
    }

    // MARK: Captures the extension asks for

    /// Waits for capture requests while the app runs. Without a relay it looks for the relay's file every 10 seconds.
    func start(onCapture: @escaping @MainActor (PageContext?) async -> Void) {
        desk.onCapture = onCapture
        waiting?.cancel()
        waiting = Task { [relay] in
            while !Task.isCancelled {
                do throws(LocalRelay.Failure) {
                    guard let capture = try await Self.nextCapture(relay) else {
                        try? await Task.sleep(for: .milliseconds(200))
                        continue
                    }
                    await onCapture(capture.context.map { PageContext(context: $0) })
                } catch {
                    try? await Task.sleep(for: .seconds(10))
                }
            }
        }
    }

    /// One wait. The request is taken off the relay before the capture starts, so it runs once.
    static func nextCapture(_ relay: LocalRelay) async throws(LocalRelay.Failure) -> Capture? {
        let found = try await relay.connect()
        guard found.capabilities.contains("handoff") else { throw .unavailable }
        let data = try await relay.call(found, "GET", "/local/v1/handoffs/wait", query: ["kind": "capture", "wait": "25"], timeout: 35)
        guard let capture = (try? JSONDecoder().decode(Answer<Capture>.self, from: data))?.first else { return nil }
        _ = try? await relay.call(found, "DELETE", "/local/v1/handoffs/\(capture.id)")
        return capture
    }

    // MARK: The extension's shortcut

    /// Waits for the keys that open the extension in the browser window with focus, empty when none has it.
    func watchShortcut(onKeys: @escaping @MainActor (ExtensionShortcut) -> Void) {
        desk.onShortcut = onKeys
        listening?.cancel()
        listening = Task { [relay] in
            while !Task.isCancelled {
                do throws(LocalRelay.Failure) {
                    if let keys = try await Self.nextShortcut(relay) { onKeys(keys) }
                } catch {
                    try? await Task.sleep(for: .seconds(10))
                }
            }
        }
    }

    static func nextShortcut(_ relay: LocalRelay) async throws(LocalRelay.Failure) -> ExtensionShortcut? {
        let found = try await relay.connect()
        guard found.capabilities.contains("shortcut") else { throw .unavailable }
        let data = try await relay.call(found, "GET", "/local/v1/handoffs/wait", query: ["kind": "shortcut", "wait": "25"], timeout: 35)
        return try relay.decode(Answer<ExtensionShortcut>.self, data).first
    }

    // MARK: A page's context

    /// Asks the extension about the browser window just captured, both ways. `onAsked` runs once
    /// the request waits for a click, `onAnswer` with the first answer, or nil when none came.
    func ask(bundleId: String, windowTitle: String?, capturedAt: Date, onAsked: @escaping @MainActor () -> Void, onAnswer: @escaping @MainActor (PageContext?) -> Void) {
        withdraw()
        let request = Self.request(bundleId: bundleId, windowTitle: windowTitle, capturedAt: capturedAt)
        let end = Date().addingTimeInterval(Self.lasts)
        desk.ask(request, browser: bundleId, onAsked: onAsked) { [weak self] page in
            self?.withdraw()
            onAnswer(page)
        }
        asking = Task { [relay, desk] in
            let answer = try? await Self.context(relay, request, until: end, onAsked: onAsked)
            guard !Task.isCancelled else { return }
            if answer == nil {
                // Without the relay, an extension that is connected, or connects later, can still answer.
                if !desk.isAsking { onAnswer(nil) }
                try? await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow)))
                guard !Task.isCancelled else { return }
            }
            desk.withdraw()
            onAnswer(answer)
        }
    }

    /// Takes the request back, when its report is sent or closed.
    func withdraw() {
        desk.withdraw()
        asking?.cancel()
        asking = nil
    }

    /// How long a request waits for its click, as at the relay.
    static let lasts: TimeInterval = 600

    static func request(bundleId: String, windowTitle: String?, capturedAt: Date) -> [String: any Sendable] {
        var browser = ["bundleId": bundleId]
        browser["windowTitle"] = windowTitle
        return [
            "kind": "context",
            "from": ["name": ReportSender.clientName, "version": ReportSender.clientVersion, "kind": "system"],
            "browser": browser,
            "capturedAt": capturedAt.formatted(.iso8601),
        ]
    }

    static func context(_ relay: LocalRelay, _ request: [String: any Sendable], until end: Date, onAsked: @MainActor () -> Void) async throws(LocalRelay.Failure) -> PageContext? {
        struct Created: Decodable { var id: String }
        let found = try await relay.connect()
        guard found.capabilities.contains("handoff") else { throw .unavailable }
        let id = try relay.decode(Created.self, await relay.call(found, "POST", "/local/v1/handoffs", json: request)).id
        let path = "/local/v1/handoffs/\(id)"
        // In its own task, because this one may have been cancelled.
        defer { Task { _ = try? await relay.call(found, "DELETE", path) } }
        onAsked()
        while !Task.isCancelled, Date() < end {
            let data = try await relay.call(found, "GET", path, query: ["wait": "25"], timeout: 35)
            let request = (try? JSONDecoder().decode(Answer<Request>.self, from: data))?.first
            if request?.answer != nil || request?.state == "answered" { return request?.answer }
            try? await Task.sleep(for: .milliseconds(200))
        }
        return nil
    }
}
