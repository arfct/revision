# Releasing the capture clients

`scripts/release.sh` builds the Mac app, the Android app and the Chrome extension and sends them out. The relay and the site deploy separately ([deployment guide](../deploy/README.md)).

| Command | Goes to | Policy |
|---|---|---|
| `scripts/release.sh mac --channel beta --notes FILE` | GitHub Releases as a prerelease, and Mac copies with Beta updates on | `release-beta` |
| `scripts/release.sh mac --channel stable --notes FILE` | GitHub Releases, and every Mac copy | `release-prod` |
| `scripts/release.sh android` | Play internal testing | `release-canary` |
| `scripts/release.sh extension` | The Chrome Web Store, for review. A person publishes the approved version | `release-prod` |

The [Primer](https://github.com/arfct/ops/blob/main/primer/deployment.md) says what each policy allows. No CI job runs these commands; every release is made by hand.

Add `--dry-run` to build and sign into `dist/` without sending anything to anyone. A Mac dry run still submits the app to Apple's notary service.

A release stops when the tree has uncommitted changes, when the commit's checks haven't all passed, and when the Mac or Android build isn't higher than the newest one published. The Web Store makes that check for the extension. Only the Mac's beta channel takes a commit that isn't on `main`.

## Identifiers

- The Mac and Android apps are both `com.artifact.revision`. The demo apps are `com.artifact.revision.demo`.
- The Android code keeps its older package, `com.artifact.feedback.capture`, in class names. It is not the application id.
- The extension's ID is `bhkhmipagponeoimbacjnlipifnkifob`, from the store item's public key in `extension/store-key.txt`. The Mac app's copy has that key in its manifest and so the same ID. The store package has no key.

## Versions

- The version people see is `MARKETING_VERSION` in `apple/FeedbackCapture/project.yml`, for the Mac and Android apps. The extension's is `version` in `extension/manifest.json`; keep them the same.
- The build number is `main`'s commit count, from `scripts/build-number.sh`, and nothing is committed for a release. The extension's package adds it as a third part: `1.0.52`.
- The Mac app carries the extension of the same commit, with the version the store's package of that commit has. `scripts/release.sh mac` builds it.
- `RevisionCommit` in the Mac app's `Info.plist` names the commit.

## The releasing Mac

It needs Xcode signed in to the team, XcodeGen, fastlane, `gh`, Node, JDK 21 and the Android SDK. Set `JAVA_HOME` and `ANDROID_HOME`, and have the JDK's `bin` on the path.

Signing keys are listed in [arfct/internal](https://github.com/arfct/internal/blob/main/fleet/signing.md), which only members can open. In a worktree, link `android/keystore` to the main checkout's copy.

Release builds use the relay at `https://feedback.artifact.com`. Set `REVISION_RELAY` to use another.

## Mac

Updates use [Sparkle](https://sparkle-project.org). The app installs an update when no capture, report or window is open, and Sparkle reopens it. Only a build from `release.sh` updates itself: one built by hand has no `RevisionCommit` and shows no Updates section in Settings.

- The appcast is `https://arfct.github.io/revision/appcast.xml`, served by GitHub Pages from the `gh-pages` branch. The first release creates the branch. Turn Pages on for it afterwards, and check that the address answers.
- `https://github.com/arfct/revision/releases/latest/download/Revision.zip` is the newest stable build.
- Notes are Markdown, written for the people who install it. Sparkle's update window and the GitHub release show them.
- To try an update from another appcast, open the app with `--args -UpdateFeed URL`.

## Android

Until the app's first rollout, Play accepts only a draft: run `PLAY_STATUS=draft scripts/release.sh android`, then roll the draft out in Play Console. Later releases need no variable.

Closed testing also needs the foreground service declaration. A draft is in [the app's README](../android/capture/README.md).

## Chrome extension

The Web Store's API can't create an item, so the first package goes up by hand:

1. Run `scripts/release.sh extension --dry-run` on `main` and upload the zip in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Fill in the store listing and the privacy tab, and set the visibility.
3. Commit `extension/store.json` with the two IDs: `{"publisher": "…", "item": "…"}`.
4. Add the release service account's address in the dashboard's Account section, and put its key at `extension/keystore/service-account.json`, which git ignores.

After that, `scripts/release.sh extension` uploads a version and submits it. `scripts/chrome-web-store.py status` reads the item's review state. After a change of visibility, the API can't publish until a version has been published once by hand.
