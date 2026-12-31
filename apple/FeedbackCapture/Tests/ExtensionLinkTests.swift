import CryptoKit
import Foundation
import Testing
import Revision

/// A folder of its own for each test. Short, because a socket's path has a limit.
private func scratch() throws -> URL {
    let folder = FileManager.default.temporaryDirectory.appending(path: "x\(UInt16.random(in: 0...UInt16.max))", directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
}

private let repo = URL(fileURLWithPath: #filePath).appending(path: "../../../..").standardizedFileURL
private func json(_ data: Data) -> [String: Any]? { try? JSONSerialization.jsonObject(with: data) as? [String: Any] }
private func fixture(_ name: String) throws -> [String: Any] { try #require(json(Data(contentsOf: repo.appending(path: "fixtures/local/\(name).json")))) }

@Suite struct ExtensionWireTests {
    @Test func theIDComesFromTheStoresKey() throws {
        let key = try String(contentsOf: repo.appending(path: "extension/store-key.txt"), encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        let hash = SHA256.hash(data: try #require(Data(base64Encoded: key)))
        let id = hash.prefix(16).flatMap { [$0 >> 4, $0 & 15] }.map { String(UnicodeScalar(97 + $0)) }.joined()
        #expect(id == ExtensionWire.extensionID)
    }

    @Test func framesPassAndBadOnesDoNot() throws {
        let pipe = Pipe()
        let (out, into) = (pipe.fileHandleForReading.fileDescriptor, pipe.fileHandleForWriting.fileDescriptor)
        try ExtensionWire.write(Data(#"{"a":"é"}"#.utf8), to: into)
        #expect(try ExtensionWire.read(out) == Data(#"{"a":"é"}"#.utf8))
        #expect(throws: ExtensionWire.Failure.tooLarge) { try ExtensionWire.write(Data(count: ExtensionWire.maxBytes + 1), to: into) }
        pipe.fileHandleForWriting.write(withUnsafeBytes(of: UInt32.max) { Data($0) })
        #expect(throws: ExtensionWire.Failure.tooLarge) { try ExtensionWire.read(out) }
        pipe.fileHandleForWriting.write(withUnsafeBytes(of: UInt32(9)) { Data($0) } + Data("{}".utf8))
        try pipe.fileHandleForWriting.close()
        #expect(throws: ExtensionWire.Failure.cutShort) { try ExtensionWire.read(out) }
        #expect(try ExtensionWire.read(out) == nil)
    }
}

@Suite struct ExtensionFilesTests {
    let files = FileManager.default

    /// An app with a helper and an extension of `version`.
    private func app(_ path: String, in folder: URL, version: String = "1.0.5") throws -> URL {
        let app = folder.appending(path: path)
        let helper = ExtensionFiles(support: folder, app: app).helper
        try files.createDirectory(at: helper.deletingLastPathComponent(), withIntermediateDirectories: true)
        files.createFile(atPath: helper.path, contents: Data(), attributes: [.posixPermissions: 0o755])
        let copy = app.appending(path: "Contents/Resources/Extension")
        try files.createDirectory(at: copy, withIntermediateDirectories: true)
        try Data(#"{"version":"\#(version)"}"#.utf8).write(to: copy.appending(path: "manifest.json"))
        return app
    }
    private func registered(_ support: URL) -> [String: Any]? {
        (try? Data(contentsOf: support.appending(path: "Google/Chrome/NativeMessagingHosts/com.artifact.revision.json"))).flatMap(json)
    }

    @Test func installedBrowsersAreToldWhereTheHelperIs() throws {
        let support = try scratch()
        defer { try? files.removeItem(at: support) }
        try files.createDirectory(at: support.appending(path: "Google/Chrome"), withIntermediateDirectories: true)
        let first = ExtensionFiles(support: support, app: try app("A/Revision.app", in: support), isRelease: true)
        #expect(first.register() == ["Google/Chrome"])
        #expect(!files.fileExists(atPath: support.appending(path: "Chromium").path))
        let manifest = try #require(registered(support))
        #expect(manifest["name"] as? String == "com.artifact.revision")
        #expect(manifest["type"] as? String == "stdio")
        #expect(manifest["allowed_origins"] as? [String] == ["chrome-extension://bhkhmipagponeoimbacjnlipifnkifob/"])
        #expect(manifest["path"] as? String == first.helper.path)

        // The app moved.
        let moved = ExtensionFiles(support: support, app: try app("B/Revision.app", in: support), isRelease: true)
        moved.register()
        #expect(registered(support)?["path"] as? String == moved.helper.path)

        // A build made by hand leaves an installed app's entry alone, until that app is gone.
        let build = ExtensionFiles(support: support, app: try app("DerivedData/Revision.app", in: support), isRelease: false)
        #expect(build.register() == [])
        #expect(registered(support)?["path"] as? String == moved.helper.path)
        try files.removeItem(at: moved.app)
        #expect(build.register() == ["Google/Chrome"])
        // And an installed app takes over a build's.
        #expect(first.register() == ["Google/Chrome"])
        #expect(registered(support)?["path"] as? String == first.helper.path)

        let translocated = ExtensionFiles(support: support, app: try app("AppTranslocation/X/Revision.app", in: support), isRelease: true)
        #expect(translocated.register() == [])
        #expect(registered(support)?["path"] as? String == first.helper.path)
    }

    @Test func theLoadedCopyIsRenewedAfterAnUpdate() throws {
        let support = try scratch()
        defer { try? files.removeItem(at: support) }
        let old = ExtensionFiles(support: support, app: try app("old.app", in: support, version: "1.0.9"), isRelease: true)
        let new = ExtensionFiles(support: support, app: try app("new.app", in: support, version: "1.0.10"), isRelease: true)
        new.refresh()
        #expect(ExtensionFiles.version(of: new.installed) == nil, "nothing is installed before the person asks")
        try old.install()
        #expect(ExtensionFiles.version(of: old.installed) == "1.0.9")
        try Data().write(to: old.installed.appending(path: "gone.js"))
        new.refresh()
        #expect(ExtensionFiles.version(of: new.installed) == "1.0.10")
        #expect(try files.contentsOfDirectory(atPath: new.installed.path) == ["manifest.json"])
        old.refresh()
        #expect(ExtensionFiles.version(of: new.installed) == "1.0.10")
        #expect(try files.contentsOfDirectory(atPath: support.appending(path: "Revision").path) == ["Browser Extension"])
    }
}

@MainActor @Suite(.timeLimit(.minutes(1))) struct ExtensionLinkTests {
    let handoffs: Handoffs
    let desk: HandoffDesk
    let support: URL

    init() throws {
        support = try scratch()
        // No relay: its folder doesn't exist.
        handoffs = Handoffs(relay: LocalRelay(home: support.appending(path: "none")))
        desk = handoffs.desk
    }

    @Test func capturesAndKeysArriveAsAtTheRelay() async throws {
        var pages: [PageContext?] = [], said: [ExtensionShortcut] = []
        desk.onCapture = { pages.append($0) }
        desk.onShortcut = { said.append($0) }
        #expect(desk.answer("POST", "/local/v1/handoffs", try fixture("handoff-capture")).status == 201)
        while pages.isEmpty { await Task.yield() }
        #expect(pages.count == 1 && pages[0]?.context.surface?.kind == .web)
        #expect(desk.answer("POST", "/local/v1/handoffs", ["kind": "shortcut", "keys": "⇧⌘2", "sender": "0123456789abcdef"]).status == 201)
        #expect(said == [ExtensionShortcut(keys: "⇧⌘2", sender: "0123456789abcdef")])
        for bad: [String: Any] in [[:], ["kind": "other"], ["kind": "shortcut"], ["kind": "shortcut", "keys": String(repeating: "x", count: 41), "sender": "a"]] {
            #expect(desk.answer("POST", "/local/v1/handoffs", bad).status == 400)
        }
        #expect(desk.answer("GET", "/v2/reports", [:]).status == 404)
        #expect(said.count == 1 && pages.count == 1)
    }

    @Test func aPageIsAskedForOnceABrowserIsConnectedAndAnsweredOnce() async throws {
        var asked = 0, answers: [PageContext?] = []
        handoffs.ask(bundleId: "com.google.Chrome", windowTitle: "A", capturedAt: Date()) { asked += 1 } onAnswer: { answers.append($0) }
        desk.browsers = ["com.microsoft.edgemac"]
        #expect(asked == 0)
        desk.browsers = ["com.google.Chrome"]
        #expect(asked == 1)
        let listed = desk.answer("GET", "/local/v1/handoffs?kind=context&state=queued", [:]).body["handoffs"] as? [[String: Any]]
        let request = try #require(listed?.first)
        #expect(request["kind"] as? String == "context")
        #expect((request["browser"] as? [String: String])?["windowTitle"] == "A")
        let id = try #require(request["id"] as? String)
        let answer: [String: Any] = ["context": ["surface": ["kind": "web", "origin": "http://localhost:5173"], "page": ["url": "http://localhost:5173/a", "title": "A"]], "targets": [NSNull()], "products": []]
        #expect(desk.answer("POST", "/local/v1/handoffs/other/answer", answer).status == 404)
        #expect(desk.answer("POST", "/local/v1/handoffs/\(id)/answer", answer).status == 200)
        #expect(desk.answer("POST", "/local/v1/handoffs/\(id)/answer", answer).status == 404)
        #expect(answers.compactMap { $0?.url } == ["http://localhost:5173/a"])
        #expect((desk.answer("GET", "/local/v1/handoffs", [:]).body["handoffs"] as? [Any])?.isEmpty == true)
    }

    /// Connects as the helper does and sends one message.
    nonisolated private func send(_ message: String, on descriptor: Int32) async throws -> [String: Any]? {
        let data = await Task.detached { () -> Data? in
            guard (try? ExtensionWire.write(Data(message.utf8), to: descriptor)) != nil else { return nil }
            return try? ExtensionWire.read(descriptor)
        }.value
        return data.flatMap(json)
    }

    @Test func twoBrowsersConnectAndABadOneIsDropped() async throws {
        defer { try? FileManager.default.removeItem(at: support) }
        var said: [ExtensionShortcut] = []
        desk.onShortcut = { said.append($0) }
        let link = ExtensionLink(desk: desk)
        link.bundled = { "1.0.5" }
        link.start(support: support)
        let path = ExtensionWire.socket(in: support).path
        func join() async throws -> Int32 {
            while true {
                if let descriptor = ExtensionWire.open(path, connect) { return descriptor }
                try await Task.sleep(for: .milliseconds(20))
            }
        }
        let (first, second) = (try await join(), try await join())
        let mode = try FileManager.default.attributesOfItem(atPath: ExtensionWire.socket(in: support).deletingLastPathComponent().path)[.posixPermissions] as? Int
        #expect(mode == 0o700)
        // A second copy of the app doesn't take the socket from this one.
        #expect(ExtensionLink.listen(at: ExtensionWire.socket(in: support)) == nil)

        for descriptor in [first, second] {
            let hello = try await send(#"{"id":1,"method":"POST","path":"/hello","body":{"name":"revision-extension","version":"1.0.4"}}"#, on: descriptor)
            #expect(hello?["id"] as? Int == 1 && hello?["status"] as? Int == 200)
            #expect((hello?["body"] as? [String: Any])?["bundled"] as? String == "1.0.5")
        }
        #expect(desk.browsers.count == 2)
        _ = try await send(#"{"id":2,"method":"POST","path":"/local/v1/handoffs","body":{"kind":"shortcut","keys":"⇧⌘2","sender":"aa"}}"#, on: first)
        #expect(said == [ExtensionShortcut(keys: "⇧⌘2", sender: "aa")])

        #expect(try await send("not json", on: first) == nil)
        while link.connections.count == 2 { try await Task.sleep(for: .milliseconds(20)) }
        #expect(said.last == ExtensionShortcut(keys: "", sender: "aa"), "its keys are free again")
        #expect(try await send(#"{"id":3,"method":"GET","path":"/local/v1/handoffs"}"#, on: second)?["status"] as? Int == 200)
        close(first)
        close(second)
        while !link.connections.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
    }
}

/// The app's side of `npm run test:mac` in extension/, which sets the environment: the real
/// extension and helper at the other end, and no local relay.
@MainActor @Suite(.enabled(if: ProcessInfo.processInfo.environment["DIRECT_SUPPORT"] != nil), .timeLimit(.minutes(2)))
struct DirectTests {
    @Test func worksWithTheExtension() async throws {
        let environment = ProcessInfo.processInfo.environment
        let support = URL(fileURLWithPath: try #require(environment["DIRECT_SUPPORT"]), isDirectory: true)
        let handoffs = Handoffs(relay: LocalRelay(home: support.appending(path: "no-relay")))
        var captures: [PageContext?] = [], said: [ExtensionShortcut] = [], answers: [PageContext?] = []
        handoffs.start { captures.append($0) }
        handoffs.watchShortcut { said.append($0) }
        let link = ExtensionLink(desk: handoffs.desk)
        link.start(support: support)
        while captures.isEmpty || said.isEmpty { try await Task.sleep(for: .milliseconds(50)) }
        #expect(captures[0]?.context.surface?.kind == .web)
        #expect(said[0].sender.count == 16)

        handoffs.ask(bundleId: try #require(environment["DIRECT_BROWSER"]), windowTitle: "New animal", capturedAt: Date()) {
            FileManager.default.createFile(atPath: support.appending(path: "asked").path, contents: nil)
        } onAnswer: { if let page = $0 { answers.append(page) } }
        while answers.isEmpty { try await Task.sleep(for: .milliseconds(50)) }
        #expect(answers[0]?.url == environment["DIRECT_PAGE"])
        try await Task.sleep(for: .seconds(1))
        #expect(captures.count == 1 && answers.count == 1, "nothing arrives twice")
    }
}
