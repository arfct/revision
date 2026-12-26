import Testing

@Suite struct HotkeyPauseTests {
    @Test func anAppThatNamesARelayHasRevision() {
        #expect(CapturedApp.hasRevision(info: ["RevisionRelay": "https://review.example.com"]))
    }

    @Test(arguments: [nil, "", "$(REVISION_RELAY)"]) func anAppWithoutAUsableRelayDoesNot(relay: String?) {
        #expect(!CapturedApp.hasRevision(info: relay.map { ["RevisionRelay": $0] } ?? [:]))
    }
}
