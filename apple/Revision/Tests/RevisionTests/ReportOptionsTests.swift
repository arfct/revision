#if os(macOS)
import AppKit
import PDFKit
import Foundation
import Testing
@testable import Revision

/// The send step's App and Destination: what is offered, what is sent, and
/// what never reaches the relay.
@MainActor @Suite struct ReportOptionsTests {
    final class Tokens: RevisionTokenStore, @unchecked Sendable {
        var value: String?
        init(_ value: String?) { self.value = value }
        func token() -> String? { value }
        func login() -> String? { value == nil ? nil : "ada-lovelace" }
        func save(token: String, login: String?) { value = token }
        func clear() { value = nil }
    }

    final class Log {
        var copied: [[RevisionReport.Image]] = []
        var saved: [[RevisionReport.Image]] = []
        var delivered: [ReportDestination] = []
        var submitted: [RevisionSubmission] = []
        var saveResult: [URL]?
        var pdfs: [(data: Data, name: String)] = []
        var shareResult: String?
    }

    static let notes = ReportedApp(bundleId: "com.example.notes", name: "Notes Example", version: "2.3.1", build: "418", windowTitle: "All notes")
    static let orrery = ReportedApp(bundleId: "org.example.orrery", name: "Orrery", version: "1.4", build: "77", windowTitle: "Planets")

    static func image() -> NSImage {
        let context = CGContext(data: nil, width: 40, height: 40, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: 40, height: 40))
        return NSImage(cgImage: context.makeImage()!, size: NSSize(width: 40, height: 40))
    }

    func options(_ stub: StubTransport, log: Log = Log(), detected: ReportedApp? = notes, remembered: [String: ReportDestination] = [:]) -> RevisionReportOptions {
        RevisionReportOptions(
            relay: RevisionRelay(product: "feedback", baseURL: relayURL, transport: stub),
            detected: detected,
            others: [Self.orrery, Self.notes],
            local: LocalDelivery(copy: { log.copied.append($0); return true }, save: { images, _ in log.saved.append(images); return log.saveResult }, sharePDF: { log.pdfs.append(($0, $1)); return log.shareResult }, savePDF: { log.pdfs.append(($0, $1)); return log.saveResult?.first }),
            remembered: { remembered[$0?.bundleId ?? "none"] },
            onDelivered: { log.delivered.append($1) }
        )
    }

    func model(_ options: RevisionReportOptions?, stub: StubTransport, log: Log = Log(), token: String? = nil, screens: Int = 1) -> RevisionSheetModel {
        let tray = RevisionTray()
        for _ in 0..<screens { tray.add(RevisionTray.Shot(image: Self.image(), capturedAt: Date(), route: "All notes")) }
        let model = RevisionSheetModel(tray: tray, select: 0, relay: RevisionRelay(product: "feedback", baseURL: relayURL, transport: stub), tokens: Tokens(token), route: nil, insets: NSEdgeInsetsZero, script: nil)
        model.submit = { submission throws(RevisionError) in
            log.submitted.append(submission)
            return RevisionReceipt(issue: nil, entry: "e", number: 4, as: "inbox")
        }
        model.options = options
        return model
    }

    func json(_ envelope: ReportEnvelope) throws -> [String: Any] {
        try #require(try JSONSerialization.jsonObject(with: envelope.encoded()) as? [String: Any])
    }

    func build(_ context: ReportEnvelope.Context? = nil, routing: ReportEnvelope.Routing? = nil) throws -> ReportAttempts.Report {
        try ReportEnvelope.build(product: "demo", message: "x", client: .init(name: "t", version: "1", kind: .system), screenshots: [], context: context, routing: routing)
    }

    // MARK: Contract

    @Test func decodesDestinationsAndTreatsMissingAsEmpty() async throws {
        let stub = StubTransport([.init(status: 200, body: #"{"products":[{"product":"demo","repo":"arfct/demo","canPush":true,"destinations":["github","slack"]},{"product":"old","repo":"arfct/old","canPush":false}]}"#)])
        let products = try await RevisionRelay(product: "x", baseURL: relayURL, transport: stub).products(token: "t")
        #expect(products.map(\.destinations) == [["github", "slack"], []])
        #expect(products[0].choices == [.relay(product: "demo"), .relay(product: "demo", adapter: "github"), .relay(product: "demo", adapter: "slack")])
        #expect(products[1].choices == [.relay(product: "old")])
    }

    @Test func encodesRoutingDestinationOnlyWhenChosen() throws {
        let one = try json(build(routing: .init(destination: "slack")).envelope)
        #expect(one["routing"] as? [String: String] == ["destination": "slack"])
        let all = try json(build().envelope)
        #expect(all["routing"] == nil)
    }

    @Test func noneSendsASystemSurfaceAlone() throws {
        let context = try #require(try json(build(.captured(app: nil, pageURL: URL(string: "https://example.com"))).envelope)["context"] as? [String: Any])
        #expect(context["surface"] as? [String: String] == ["kind": "system"])
        #expect(context["app"] == nil)
        #expect(context["page"] == nil)
    }

    @Test func aRetryKeepsItsIdAndOtherContentGetsANewOne() throws {
        var attempts = ReportAttempts()
        let first = attempts.resolve(try build(.captured(app: Self.notes)))
        let retry = attempts.resolve(try build(.captured(app: Self.notes)))
        #expect(retry.envelope == first.envelope)
        let otherApp = attempts.resolve(try build(.captured(app: nil)))
        let otherDestination = attempts.resolve(try build(.captured(app: Self.notes), routing: .init(destination: "slack")))
        #expect(Set([first, otherApp, otherDestination].map(\.envelope.id)).count == 3)
        #expect(attempts.resolve(try build(.captured(app: Self.notes))).envelope.id == first.envelope.id)
    }

    // MARK: Choices

    @Test func anotherAppLeavesTheDetectedWindowAndPageBehind() async {
        let stub = StubTransport([]), log = Log()
        var browser = Self.notes
        browser.isBrowser = true
        let options = options(stub, detected: browser)
        #expect(options.apps.map(\.id) == ["com.example.notes", "org.example.orrery"])
        options.pageAddress = "example.com/a"
        #expect(options.pageURL?.absoluteString == "https://example.com/a")
        let model = model(options, stub: stub, log: log, token: "t")
        model.draft.message = "Hi"
        options.choose(destination: .relay(product: "demo", adapter: "slack"))
        options.choose(app: "org.example.orrery")
        await model.send()
        #expect(log.submitted.first?.app?.bundleId == "org.example.orrery")
        #expect(log.submitted.first?.app?.windowTitle == nil)
        #expect(log.submitted.first?.pageURL == nil)
        #expect(log.submitted.first?.screenshots.first?.route == nil)
        #expect(log.submitted.first?.destination == .relay(product: "demo", adapter: "slack"))
    }

    @Test func noneDropsTheScreenshotsTitles() async {
        let stub = StubTransport([]), log = Log()
        let options = options(stub, remembered: ["com.example.notes": .relay(product: "demo")])
        let model = model(options, stub: stub, log: log, token: "t")
        model.draft.message = "Hi"
        options.choose(destination: .relay(product: "demo"))
        options.choose(app: nil)
        await model.send()
        #expect(log.submitted.count == 1)
        #expect(log.submitted.first?.app == nil)
        #expect(log.submitted.first?.screenshots.first?.route == nil)
    }

    @Test func anAppSuggestsADestinationUntilOneIsPicked() {
        let options = options(StubTransport([]), remembered: ["com.example.notes": .relay(product: "demo"), "org.example.orrery": .copyImage, "none": .saveFile])
        #expect(options.destination == .relay(product: "demo"))
        options.choose(app: "org.example.orrery")
        #expect(options.destination == .copyImage)
        options.choose(app: nil)
        #expect(options.destination == .saveFile)
        options.choose(destination: .relay(product: "engine-notes"))
        options.choose(app: "com.example.notes")
        #expect(options.destination == .relay(product: "engine-notes"))
    }

    @Test func aDestinationTheRelayNoLongerListsIsCleared() async {
        let body = #"{"products":[{"product":"demo","repo":"arfct/demo","canPush":true,"destinations":["github","slack"]}]}"#
        let cases: [(ReportDestination, ReportDestination?)] = [
            (.relay(product: "gone"), nil),
            (.relay(product: "demo", adapter: "discord"), nil),
            (.relay(product: "demo", adapter: "slack"), .relay(product: "demo", adapter: "slack")),
            (.copyImage, .copyImage),
        ]
        for (saved, expected) in cases {
            // With no app there is nothing to resolve, so listing is the only request.
            let options = options(StubTransport([.init(status: 200, body: body)]), detected: nil, remembered: ["none": saved])
            options.refresh(token: "t")
            #expect(options.destination == saved)
            await options.listing?.value
            #expect(options.destination == expected)
            #expect(!options.destinationPicked)
        }
    }

    // MARK: Local destinations

    @Test func copyingTakesEveryDrawnImageAndMakesNoRequest() async throws {
        let stub = StubTransport([]), log = Log()
        let options = options(stub, log: log, remembered: ["com.example.notes": .copyImage])
        let model = model(options, stub: stub, log: log, screens: 2)
        model.draft.addMarkup(RevisionMarkup(tool: .redact, points: [CGPoint(x: 0, y: 0), CGPoint(x: 1, y: 1)]))
        await model.start()
        await model.loadDestination()
        #expect(model.sendTitle == "Copy")
        #expect(model.canSend)
        await model.send()
        #expect(stub.sent.isEmpty)
        #expect(log.submitted.isEmpty)
        let images = try #require(log.copied.first)
        #expect(images.count == 2)
        #expect(images[0].data != images[1].data)
        #expect(log.delivered == [.copyImage])
        #expect(model.step == .finished(.copied(2)))
    }

    @Test func cancellingTheSavePanelLosesNothing() async {
        let stub = StubTransport([]), log = Log()
        let options = options(stub, log: log, remembered: ["com.example.notes": .saveFile])
        let model = model(options, stub: stub, log: log)
        model.draft.message = "Kept"
        model.goToConfirm()
        #expect(model.sendTitle == "Save")
        await model.send()
        #expect(model.step == .confirm)
        #expect(model.draft.message == "Kept")
        #expect(model.tray.count == 1)
        #expect(!model.sending)
        #expect(log.delivered.isEmpty)
        log.saveResult = [URL(fileURLWithPath: "/tmp/a.png")]
        await model.send()
        #expect(model.step == .finished(LocalResult(title: "Saved.", detail: "a.png")))
        #expect(stub.sent.isEmpty)
    }

    @Test func aPDFHasTheWholeReportAndMakesNoRequest() async throws {
        let stub = StubTransport([]), log = Log()
        let options = options(stub, log: log, remembered: ["com.example.notes": .sharePDF])
        let model = model(options, stub: stub, log: log, screens: 2)
        model.draft.message = "Whole screen message"
        model.draft.tap(x: 0.5, y: 0.5)
        model.draft.focusedText = "First pin"
        let moved = model.draft.select(page: 1)
        #expect(moved)
        model.draft.drag(from: CGPoint(x: 0.1, y: 0.1), to: CGPoint(x: 0.6, y: 0.6))
        model.draft.focusedText = "第二のコメント"
        model.goToConfirm()
        #expect(model.sendTitle == "Share")
        #expect(model.canSend)
        // Cancelled in the share menu: nothing is lost.
        await model.send()
        #expect(model.step == .confirm)
        #expect(model.tray.count == 2)
        #expect(log.delivered.isEmpty)
        log.shareResult = "Mail"
        await model.send()
        #expect(model.step == .finished(.shared("Mail")))
        #expect(log.delivered == [.sharePDF])
        #expect(stub.sent.isEmpty && log.submitted.isEmpty)
        let pdf = try #require(log.pdfs.last)
        #expect(pdf.name.hasPrefix("Notes Example 20"))
        let document = try #require(PDFDocument(data: pdf.data))
        #expect(document.pageCount == 2)
        let first = try #require(document.page(at: 0)?.string), second = try #require(document.page(at: 1)?.string)
        for text in ["Notes Example", "Version 2.3.1 (418)", "Whole screen message", "First pin"] { #expect(first.contains(text)) }
        #expect(second.contains("第二のコメント") && second.contains("2"))
    }

    @Test func savingAPDFTakesOneFile() async {
        let stub = StubTransport([]), log = Log()
        let options = options(stub, log: log, remembered: ["com.example.notes": .savePDF])
        let model = model(options, stub: stub, log: log, screens: 2)
        #expect(model.sendTitle == "Save")
        log.saveResult = [URL(fileURLWithPath: "/tmp/a.pdf")]
        await model.send()
        #expect(model.step == .finished(LocalResult(title: "Saved.", detail: "a.pdf")))
        #expect(log.saved.isEmpty && stub.sent.isEmpty)
    }

    @Test func aLongReportRunsOverSeveralPages() throws {
        let image = try #require(RevisionImageEncoder.encode(Self.image().bitmap!, markup: []))
        let long = (1...400).map { "word\($0)" }.joined(separator: " ")
        let comments = (1...8).map { ReportPDF.Comment(number: $0, comment: RevisionComment(x: 1, y: 0, text: "\(long) end\($0)")) }
        let data = try #require(ReportPDF(title: "Long", details: [], message: long, screenshots: [.init(image: image, scale: 1, comments: comments)]).data())
        let document = try #require(PDFDocument(data: data))
        #expect(document.pageCount > 2)
        let text = try #require(document.string)
        for n in 1...8 { #expect(text.contains("end\(n)")) }
    }

    @Test func aSharedCopyIsKeptForADay() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let first = try SharePicker.file(Data([1]), name: "N", in: root)
        let second = try SharePicker.file(Data([2]), name: "N", in: root)
        #expect(first != second && first.lastPathComponent == "N.pdf")
        #expect(FileManager.default.fileExists(atPath: first.path))
        _ = try SharePicker.file(Data([3]), name: "N", in: root, now: Date().addingTimeInterval(90_000))
        #expect(!FileManager.default.fileExists(atPath: first.path))
    }

    @Test func savingSeveralImagesNeverReplacesAFile() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let images = [RevisionReport.Image(data: Data([1]), mimeType: "image/png"), RevisionReport.Image(data: Data([2]), mimeType: "image/jpeg")]
        #expect(try LocalDelivery.write(images, named: "N", to: folder).map(\.lastPathComponent) == ["N 1.png", "N 2.jpg"])
        #expect(try LocalDelivery.write(images, named: "N", to: folder).map(\.lastPathComponent) == ["N 1 (2).png", "N 2 (2).jpg"])
    }

    @Test func aRelayDestinationNeedsSignInAndContent() {
        let stub = StubTransport([])
        let options = options(stub, remembered: ["com.example.notes": .relay(product: "demo")])
        let signedOut = model(options, stub: stub)
        signedOut.draft.message = "Hi"
        #expect(!signedOut.canSend)
        let signedIn = model(options, stub: stub, token: "t")
        #expect(!signedIn.canSend)
        signedIn.draft.message = "Hi"
        #expect(signedIn.canSend)
        #expect(signedIn.sendTitle == "Send")
    }

    @Test func withoutOptionsNothingChanges() {
        let model = model(nil, stub: StubTransport([]))
        #expect(!model.canSend)
        model.draft.message = "Hi"
        #expect(model.canSend)
        #expect(model.sendTitle == "Send")
    }
}
#endif
