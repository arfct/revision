import Sparkle
import SwiftUI

/// Sparkle's updates, for a build `scripts/release.sh` made. Any other build has no
/// commit in its Info.plist and never updates, so a release can't replace it.
///
/// Sparkle installs a downloaded update when the app quits. A menu bar app seldom
/// quits, so this installs it as soon as the app is idle, and Sparkle reopens the app.
@MainActor @Observable
final class Updates: NSObject, SPUUpdaterDelegate {
    static let shared = Updates()

    /// This build's version, or nil when it doesn't update.
    let version: String?
    /// Whether a capture, a report or a window is open. Set by AppController.
    @ObservationIgnored var isInUse: () -> Bool = { false }

    var checks = true { didSet { controller.updater.automaticallyChecksForUpdates = checks } }
    var installs = true { didSet { controller.updater.automaticallyDownloadsUpdates = installs } }
    var beta = UserDefaults.standard.bool(forKey: betaKey) { didSet { UserDefaults.standard.set(beta, forKey: Self.betaKey) } }

    nonisolated private static let betaKey = "BetaUpdates"
    @ObservationIgnored private var idleTimer: Timer?
    @ObservationIgnored private var install: (() -> Void)?
    @ObservationIgnored private lazy var controller =
        SPUStandardUpdaterController(startingUpdater: false, updaterDelegate: self, userDriverDelegate: nil)

    private override init() {
        let info = Bundle.main.infoDictionary ?? [:]
        let released = (info["RevisionCommit"] as? String)?.isEmpty == false
        version = released ? "\(info["CFBundleShortVersionString"] ?? "") (\(info["CFBundleVersion"] ?? ""))" : nil
        super.init()
    }

    func start() {
        guard let version else { return }
        checks = controller.updater.automaticallyChecksForUpdates
        installs = controller.updater.automaticallyDownloadsUpdates
        controller.startUpdater()
        log.info("updates on, version \(version, privacy: .public)")
    }

    func checkNow() { controller.checkForUpdates(nil) }

    nonisolated func allowedChannels(for updater: SPUUpdater) -> Set<String> {
        UserDefaults.standard.bool(forKey: Self.betaKey) ? ["beta"] : []
    }

    /// `--args -UpdateFeed <url>` tries an update from another appcast.
    nonisolated func feedURLString(for updater: SPUUpdater) -> String? {
        UserDefaults.standard.string(forKey: "UpdateFeed")
    }

    func updater(_ updater: SPUUpdater, willInstallUpdateOnQuit item: SUAppcastItem, immediateInstallationBlock immediateInstallHandler: @escaping () -> Void) -> Bool {
        install = immediateInstallHandler
        idleTimer?.invalidate()
        idleTimer = .scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.installIfIdle() }
        }
        return true
    }

    private func installIfIdle() {
        guard let install, !isInUse() else { return }
        idleTimer?.invalidate()
        idleTimer = nil
        self.install = nil
        log.info("installing an update")
        install()
    }
}

/// Settings' Updates section. A build that doesn't update has none.
struct UpdatesSection: View {
    @Bindable private var updates = Updates.shared

    var body: some View {
        if let version = updates.version {
            Section("Updates") {
                LabeledContent("Version \(version)") { Button("Check Now") { updates.checkNow() } }
                Toggle("Check for updates automatically", isOn: $updates.checks)
                Toggle("Install updates automatically", isOn: $updates.installs).disabled(!updates.checks)
                Toggle("Beta updates", isOn: $updates.beta)
            }
        }
    }
}
