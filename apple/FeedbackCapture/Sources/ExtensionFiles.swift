import Foundation

/// The files that let Chrome and this app find each other: the note in each browser's folder
/// that names the helper, and the unpacked copy of the extension that a person loads.
struct ExtensionFiles {
    var support: URL = ExtensionWire.support
    var app: URL = Bundle.main.bundleURL
    /// Whether scripts/release.sh made this app.
    var isRelease = (Bundle.main.infoDictionary?["RevisionCommit"] as? String)?.isEmpty == false

    // MARK: The helper

    /// Where each Chromium browser keeps its data, under Application Support.
    static let browsers = [
        "Google/Chrome", "Google/Chrome Beta", "Google/Chrome Dev", "Google/Chrome Canary", "Chromium",
        "Microsoft Edge", "Microsoft Edge Beta", "Microsoft Edge Dev", "Microsoft Edge Canary",
        "BraveSoftware/Brave-Browser", "Arc/User Data", "Vivaldi",
    ]

    var helper: URL { app.appending(path: "Contents/Helpers/revision-extension-host") }

    var hostManifest: Data {
        let manifest: [String: Any] = [
            "name": ExtensionWire.hostName, "description": "Connects the Revision extension to Revision for Mac.",
            "path": helper.path, "type": "stdio", "allowed_origins": [ExtensionWire.origin],
        ]
        return try! JSONSerialization.data(withJSONObject: manifest, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
    }

    /// Tells the browsers that are installed where the helper is. A browser without a data
    /// folder is left alone. Returns the browsers that know this copy.
    @discardableResult
    func register() -> [String] {
        let files = FileManager.default
        // macOS runs an app straight from a download at a path that is gone after it quits.
        guard !app.path.contains("/AppTranslocation/"), files.isExecutableFile(atPath: helper.path) else { return [] }
        return Self.browsers.filter { browser in
            var isFolder: ObjCBool = false
            let data = support.appending(path: browser)
            guard files.fileExists(atPath: data.path, isDirectory: &isFolder), isFolder.boolValue else { return false }
            let folder = data.appending(path: "NativeMessagingHosts")
            let file = folder.appending(path: ExtensionWire.hostName + ".json")
            let current = try? Data(contentsOf: file)
            if current == hostManifest { return true }
            if !isRelease, let current, isInstalled(current) { return false }
            do {
                try files.createDirectory(at: folder, withIntermediateDirectories: true)
                try hostManifest.write(to: file, options: .atomic)
                return true
            } catch {
                log.error("extension: can't register with \(browser, privacy: .public): \(error.localizedDescription, privacy: .public)")
                return false
            }
        }
    }

    /// Whether a host manifest names the helper of an app that is still there and isn't a
    /// build in Xcode's folder. A build someone made by hand doesn't take its place.
    private func isInstalled(_ manifest: Data) -> Bool {
        guard let path = (try? JSONSerialization.jsonObject(with: manifest) as? [String: Any])?["path"] as? String else { return false }
        return !path.contains("/DerivedData/") && FileManager.default.isExecutableFile(atPath: path)
    }

    // MARK: The extension's copy

    /// The extension as this app carries it.
    var bundled: URL { app.appending(path: "Contents/Resources/Extension") }
    /// The copy Chrome loads. Not the one in the app, because an update replaces the app.
    var installed: URL { support.appending(path: "Revision/Browser Extension") }

    static func version(of folder: URL) -> String? {
        guard let data = try? Data(contentsOf: folder.appending(path: "manifest.json")) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["version"] as? String
    }

    /// Puts this app's copy in the folder Chrome loads. The new copy is complete before it
    /// changes places with the old one, in one step.
    func install() throws {
        let files = FileManager.default
        let staging = support.appending(path: "Revision/.extension-\(UUID().uuidString)")
        try files.createDirectory(at: staging.deletingLastPathComponent(), withIntermediateDirectories: true)
        defer { try? files.removeItem(at: staging) }
        try files.copyItem(at: bundled, to: staging)
        if renamex_np(staging.path, installed.path, UInt32(RENAME_SWAP)) == 0 { return }
        guard errno == ENOENT else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        try files.moveItem(at: staging, to: installed)
    }

    /// After an update of the app, renews the copy a person has loaded. An older app leaves a newer copy alone.
    func refresh() {
        guard let old = Self.version(of: installed), let new = Self.version(of: bundled),
              new.compare(old, options: .numeric) != .orderedAscending,
              !FileManager.default.contentsEqual(atPath: bundled.path, andPath: installed.path) else { return }
        do {
            try install()
            log.info("extension: renewed \(old, privacy: .public) with \(new, privacy: .public)")
        } catch {
            log.error("extension: not renewed: \(error.localizedDescription, privacy: .public)")
        }
    }
}
