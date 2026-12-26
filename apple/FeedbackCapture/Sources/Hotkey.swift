import AppKit
import Carbon.HIToolbox

/// One global shortcut through Carbon's `RegisterEventHotKey`, which needs no
/// Accessibility or Input Monitoring permission.
@MainActor
final class Hotkey {
    private var ref: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private var shortcut: Shortcut?
    /// Off while an app with its own Revision is in front, so the keys reach that app.
    private(set) var isPaused = false
    private let action: @MainActor () -> Void
    private static let signature: OSType = 0x4642_4b43 // "FBKC"

    init(action: @escaping @MainActor () -> Void) {
        self.action = action
    }

    /// Registers `shortcut`, replacing the one before. False when another app holds it.
    @discardableResult
    func register(_ shortcut: Shortcut) -> Bool {
        unregister()
        self.shortcut = shortcut
        if isPaused { return true }
        if handler == nil {
            var type = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            let context = Unmanaged.passUnretained(self).toOpaque()
            InstallEventHandler(GetApplicationEventTarget(), { _, _, context in
                guard let context else { return noErr }
                let hotkey = Unmanaged<Hotkey>.fromOpaque(context).takeUnretainedValue()
                MainActor.assumeIsolated { hotkey.action() }
                return noErr
            }, 1, &type, context, &handler)
        }
        let id = EventHotKeyID(signature: Self.signature, id: 1)
        let status = RegisterEventHotKey(shortcut.keyCode, shortcut.modifiers, id, GetApplicationEventTarget(), 0, &ref)
        if status != noErr {
            log.error("hotkey \(shortcut.display, privacy: .public) not registered: \(status, privacy: .public)")
            ref = nil
            return false
        }
        log.info("hotkey \(shortcut.display, privacy: .public) registered")
        return true
    }

    /// Gives the shortcut up, or takes it back.
    func pause(_ paused: Bool) {
        guard paused != isPaused else { return }
        isPaused = paused
        if paused {
            unregister()
            log.info("hotkey paused")
        } else if let shortcut {
            register(shortcut)
        }
    }

    func unregister() {
        if let ref { UnregisterEventHotKey(ref) }
        ref = nil
    }
}
