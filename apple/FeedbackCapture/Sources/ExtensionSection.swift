import AppKit
import SwiftUI

/// Settings' Browser extension section: what is connected, and how to add the copy in this app.
/// Chrome lets no app add an extension, so the person loads the folder.
struct ExtensionSection: View {
    // When the extension is public in the Chrome Web Store, its address goes here and a link to it replaces these steps.
    var link: ExtensionLink
    var files: ExtensionFiles
    @State var showsSteps = false
    @State private var error: String?

    private var connected: String? {
        let named = link.connections.values.compactMap { connection in
            connection.version.map { "\(connection.browser.flatMap { CapturedApp.extensionBrowsers[$0] } ?? "Browser") (\($0))" }
        }
        return named.isEmpty ? nil : Set(named).sorted().formatted(.list(type: .and))
    }

    var body: some View {
        Section("Browser extension") {
            LabeledContent("Connected", value: connected ?? "No browser")
            Text("Fills in a page's address and elements when you click Revision in the browser, and captures the pages the browser keeps extensions out of.")
                .font(.callout).foregroundStyle(.secondary)
            LabeledContent("Chrome, Edge, Brave and Arc") {
                Button(ExtensionFiles.version(of: files.installed) == nil ? "Install…" : "Show Folder") { install() }
            }
            if let error { Text(error).foregroundStyle(.red).font(.callout) }
            if showsSteps {
                VStack(alignment: .leading, spacing: 8) {
                    step(1) {
                        Text("Open chrome://extensions in the browser and turn on Developer mode.")
                        Button("Copy Address") {
                            NSPasteboard.general.clearContents()
                            NSPasteboard.general.setString("chrome://extensions", forType: .string)
                        }
                    }
                    step(2) { Text("Drag the Browser Extension folder from Finder onto that page. Leave the folder where it is: this app keeps it up to date.") }
                    step(3) { Text("On the extension's card choose Details, then Extension options, then Connect to Revision for Mac.") }
                }
            }
        }
    }

    private func step(_ number: Int, @ViewBuilder content: () -> some View) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("\(number).").monospacedDigit().foregroundStyle(.secondary)
            content()
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func install() {
        do {
            if ExtensionFiles.version(of: files.installed) == nil { try files.install() }
            files.register()
            error = nil
            showsSteps = true
            NSWorkspace.shared.activateFileViewerSelecting([files.installed])
        } catch {
            self.error = "The extension couldn't be copied. \(error.localizedDescription)"
        }
    }
}
