import Foundation

/// What a copy of the extension says when its browser's focus changes.
struct ExtensionShortcut: Decodable, Equatable, Sendable {
    /// As Chrome shows them, such as ⇧⌘2. Empty when none of its windows has focus.
    var keys: String
    /// One copy of the extension, in one browser profile.
    var sender: String
}

/// Decides when the global hotkey is off: while an app with its own Revision is in front, or
/// a browser whose extension opens with the same keys.
struct HotkeyYield {
    /// How long a browser that had the extension before may take to say so again.
    static let grace: TimeInterval = 3
    /// The extension's word and the app switch arrive in either order, this close together.
    static let together: TimeInterval = 1

    private var front: String?
    private var frontHasRevision = false
    /// Browsers whose extension had the keys when they were last in front.
    private var covered: Set<String> = []
    private var said: (shortcut: ExtensionShortcut, at: Date)?
    /// When the front browser stops being trusted, unless its extension speaks.
    private(set) var deadline: Date?

    /// An app came to the front.
    mutating func activated(_ bundleId: String?, hasRevision: Bool, keys: String, now: Date = Date()) {
        front = bundleId
        frontHasRevision = hasRevision
        deadline = nil
        guard isExtensionBrowser, let front else { return }
        if let said, !said.shortcut.keys.isEmpty, now.timeIntervalSince(said.at) < Self.together { cover(front, said.shortcut.keys == keys) }
        else if covered.contains(front) { deadline = now.addingTimeInterval(Self.grace) }
    }

    /// The extension said which keys open it, or nothing when no window of its browser has focus.
    mutating func heard(_ shortcut: ExtensionShortcut, keys: String, now: Date = Date()) {
        // Another browser or profile lost focus after this one got it.
        if shortcut.keys.isEmpty, let said, said.shortcut.sender != shortcut.sender { return }
        said = (shortcut, now)
        guard isExtensionBrowser, let front else { return }
        deadline = nil
        cover(front, shortcut.keys == keys)
    }

    /// The grace ran out: the extension was removed or turned off, or the relay stopped.
    mutating func expire(now: Date = Date()) {
        guard let deadline, now >= deadline, let front else { return }
        self.deadline = nil
        covered.remove(front)
    }

    var isPaused: Bool { frontHasRevision || (isExtensionBrowser && front.map(covered.contains) ?? false) }

    private var isExtensionBrowser: Bool { front.map { CapturedApp.extensionBrowsers[$0] != nil } ?? false }

    private mutating func cover(_ browser: String, _ covers: Bool) {
        if covers { covered.insert(browser) } else { covered.remove(browser) }
    }
}
