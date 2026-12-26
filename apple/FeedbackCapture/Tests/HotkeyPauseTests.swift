import Foundation
import Testing

@Suite struct HotkeyPauseTests {
    @Test func anAppThatNamesARelayHasRevision() {
        #expect(CapturedApp.hasRevision(info: ["RevisionRelay": "https://review.example.com"]))
    }

    @Test(arguments: [nil, "", "$(REVISION_RELAY)"]) func anAppWithoutAUsableRelayDoesNot(relay: String?) {
        #expect(!CapturedApp.hasRevision(info: relay.map { ["RevisionRelay": $0] } ?? [:]))
    }

    private let chrome = "com.google.Chrome", keys = "⇧⌘2", start = Date(timeIntervalSince1970: 0)

    @Test func theExtensionTakesItsKeysOnlyWhileItsBrowserIsInFront() {
        var yield = HotkeyYield()
        yield.activated(chrome, hasRevision: false, keys: keys, now: start)
        #expect(!yield.isPaused)
        yield.heard(says(keys), keys: keys, now: start + 0.2)
        #expect(yield.isPaused)
        yield.activated("com.apple.finder", hasRevision: false, keys: keys, now: start + 5)
        #expect(!yield.isPaused)
        yield.activated("com.apple.Safari", hasRevision: false, keys: keys, now: start + 9)
        #expect(!yield.isPaused)
    }

    @Test func otherKeysLeaveTheHotkeyOn() {
        var yield = HotkeyYield()
        yield.activated(chrome, hasRevision: false, keys: keys, now: start)
        yield.heard(says("⌥⇧F"), keys: keys, now: start)
        #expect(!yield.isPaused)
    }

    @Test func theExtensionMaySpeakBeforeTheSwitchIsSeen() {
        var yield = HotkeyYield()
        yield.activated("com.apple.finder", hasRevision: false, keys: keys, now: start)
        yield.heard(says(keys), keys: keys, now: start + 5)
        #expect(!yield.isPaused)
        yield.activated(chrome, hasRevision: false, keys: keys, now: start + 5.1)
        #expect(yield.isPaused)
        #expect(yield.deadline == nil)
    }

    @Test func aRemovedExtensionGivesTheHotkeyBack() {
        var yield = HotkeyYield()
        yield.activated(chrome, hasRevision: false, keys: keys, now: start)
        yield.heard(says(keys), keys: keys, now: start)
        yield.activated("com.apple.finder", hasRevision: false, keys: keys, now: start + 10)
        yield.activated(chrome, hasRevision: false, keys: keys, now: start + 20)
        #expect(yield.isPaused)
        yield.expire(now: start + 24)
        #expect(!yield.isPaused)
    }

    @Test func anotherProfilesGoodbyeDoesNotEndThisOnesTurn() {
        var yield = HotkeyYield()
        yield.activated(chrome, hasRevision: false, keys: keys, now: start)
        yield.heard(says(keys, "a"), keys: keys, now: start)
        yield.heard(says(keys, "b"), keys: keys, now: start + 5)
        yield.heard(says("", "a"), keys: keys, now: start + 5.1)
        #expect(yield.isPaused)
        // A window of a profile without the extension.
        yield.heard(says("", "b"), keys: keys, now: start + 9)
        #expect(!yield.isPaused)
    }

    private func says(_ keys: String, _ sender: String = "a") -> ExtensionShortcut { .init(keys: keys, sender: sender) }
}
