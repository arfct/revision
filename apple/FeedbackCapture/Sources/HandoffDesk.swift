import Foundation
import Revision

/// The handoffs of a directly connected extension. It answers the same requests, with the
/// same bodies, as the local relay (docs/protocols/local-agent.md, section 6), for this app only.
@MainActor
final class HandoffDesk {
    typealias Reply = (status: Int, body: [String: Any])

    var onCapture: ((PageContext?) async -> Void)?
    var onShortcut: ((ExtensionShortcut) -> Void)?
    /// The browsers with a connected extension, by bundle id. Nil for one that isn't known.
    var browsers: [String?] = [] { didSet { offer() } }

    private struct Request {
        var id: String
        var browser: String
        var body: [String: Any]
        /// Until an extension that can answer is connected, there is nothing to ask the person to click.
        var onAsked: (() -> Void)?
        var onAnswer: (PageContext) -> Void
    }
    private var request: Request?

    /// Whether the person has been asked to click, and hasn't yet.
    var isAsking: Bool { request.map { $0.onAsked == nil } ?? false }

    /// Leaves a request for a page's context. Only the newest is kept.
    func ask(_ body: [String: Any], browser: String, onAsked: @escaping () -> Void, onAnswer: @escaping (PageContext) -> Void) {
        request = Request(id: UUID().uuidString, browser: browser, body: body, onAsked: onAsked, onAnswer: onAnswer)
        offer()
    }

    func withdraw() { request = nil }

    private func offer() {
        guard let request, let onAsked = request.onAsked, browsers.contains(where: { $0 == nil || $0 == request.browser }) else { return }
        self.request?.onAsked = nil
        onAsked()
    }

    func answer(_ method: String, _ path: String, _ body: [String: Any]) -> Reply {
        let parts = path.prefix { $0 != "?" }.split(separator: "/").map(String.init)
        guard parts.starts(with: ["local", "v1", "handoffs"]) else { return Self.refusal(404, "not_found", "Revision for Mac doesn't answer that.") }
        switch (method, parts.count) {
        case ("GET", 3):
            // The extension only looks for requests for a page's context.
            return (200, ["handoffs": request.map { [$0.body.merging(["id": $0.id, "state": "queued"]) { $1 }] } ?? []])
        case ("POST", 3): return post(body)
        case ("POST", 5) where parts[4] == "answer":
            guard let request, request.id == parts[3] else { return Self.refusal(404, "not_found", "Revision for Mac no longer needs this page.") }
            guard let page = Self.decode(PageContext.self, body) else { return Self.bad }
            self.request = nil
            request.onAnswer(page)
            return (200, [:])
        default: return Self.refusal(404, "not_found", "Revision for Mac doesn't answer that.")
        }
    }

    private func post(_ body: [String: Any]) -> Reply {
        let id = UUID().uuidString
        switch body["kind"] as? String {
        case "capture":
            guard let capture = Self.decode(Handoffs.Capture.self, body.merging(["id": id]) { $1 }) else { return Self.bad }
            Task { await onCapture?(capture.context.map { PageContext(context: $0) }) }
        case "shortcut":
            guard let said = Self.decode(ExtensionShortcut.self, body), said.keys.count <= 40, 1...64 ~= said.sender.count else { return Self.bad }
            onShortcut?(said)
        default: return Self.bad
        }
        return (201, ["id": id])
    }

    static func refusal(_ status: Int, _ code: String, _ message: String) -> Reply { (status, ["error": code, "message": message]) }
    static let bad = refusal(400, "bad_json", "Revision for Mac couldn't read that.")

    private static func decode<T: Decodable>(_ type: T.Type, _ body: [String: Any]) -> T? {
        (try? JSONSerialization.data(withJSONObject: body)).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }
}
