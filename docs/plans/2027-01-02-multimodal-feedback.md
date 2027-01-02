# Revision next: complete reports, a closed loop, then a shared clock

Author: Artifact Agent (Claude), 2027-01-02, branch `multimodal-plan`, cut from `main` at 6854384. This plan follows [the platform plan](2026-12-19-platform.md) and would replace its phases 4, 6 and 7. It is a proposal kept for later: its decisions are open, and [#84](https://github.com/arfct/revision/issues/84) tracks them. Production figures are read-only aggregates taken on 2027-01-02. Everything else is cited as `path:line` from the code at that commit.

## Verdict

The relay is sound and almost unused. It holds 46 reports. Most are tests by Artifact, none has reached `fixed`, and none came from the extension or either capture app.

The clients built into products send the poorest report. The embedded widget and both kits still post the version 1 form: one or more screenshots with the marks burned in, and no element, no console, no report id.

The loop is open on the return side. The relay delivered 34 stored reports to GitHub. 20 of those issues are now closed and 14 are deleted, and all 34 reports still say `new`, because nothing carries the change back.

Multimodal is the third job, not the first. It means one clock shared by speech, marks, screenshots and taps, sent as text an agent can read. iOS already binds speech to marks by time and then discards the times.

The order is: prove the clients on devices and close the loop, side by side, then move the widget to version 2, then add the clock. Video, uploaded audio and model summaries are cut.

This plan is not about the site, distribution, naming, or the local relay's protocol.

## What works

### Proven live

- The widget to the relay to GitHub. Real remarks arrived as issues in November 2026, for example "Clean up the top bar", before the relay stored reports. 26 of the 46 stored reports are `feedback-v1`, the name the relay gives the version 1 form (`src/v2/reports.ts:361`): 9 came with a web origin and 17 without one. By their titles, most of the GitHub issues that still exist for them are tests.
- Delivery. 34 GitHub, 12 inbox and 27 Slack deliveries, none failed. Retries exist (6 attempts, `src/destinations/index.ts:29`) and have had nothing to do.

### Works, tested only by us or with stubs

- `POST /v2/reports` and its events. The 20 non-widget reports come from names such as `curl` and `probe`.
- The extension, the Mac capture app and the Android capture app. Each builds version 2 envelopes (`extension/src/lib/envelope.js:140`, `apple/FeedbackCapture/Sources/ReportSender.swift:16`, `android/core/src/main/kotlin/com/artifact/revision/v2/SystemCaptureReport.kt:53`). None has a report in production. Device trials are open in [#47](https://github.com/arfct/revision/issues/47).
- Speech on iOS. Apple's on-device transcriber with word times (`apple/Revision/Sources/Revision/UI/RevisionListener.swift:106`), matched to marks by time (`apple/Revision/Sources/Revision/Core/SpeechAndInk.swift:77`). Untested on a device: [#44](https://github.com/arfct/revision/issues/44).
- Status, claim, reply, link and verdict events (`src/v2/reports.ts:179`). Production holds 2 status events and 3 verdicts, and no reply, link, claim or agent event.
- Discord, webhook and agent adapters: built, zero deliveries. Inbox and Slack deliver in production; their live checks are open: [#19](https://github.com/arfct/revision/issues/19), [#78](https://github.com/arfct/revision/issues/78).
- The local relay. Its protocol document still says nothing in it is built (`docs/protocols/local-agent.md:7`); `local/` is 1,247 lines.

### Built, unmerged

- [#33](https://github.com/arfct/revision/pull/33), hosted `POST /mcp`. Fails type-check and tests after merging main.
- [#34](https://github.com/arfct/revision/pull/34), builds, compare and verdicts. Fails the same way, and its migration collides with `migrations/0004_sessions.sql`.

### Schema only

- `audio` attachments: accepted up to 10 MB (`src/v2/envelope.ts:13`), sent by no client, shown by no destination.
- `video`: declared, refused with 415 (`src/v2/reports.ts:57`).
- `context.actions` and `context.hierarchy` (`schema/report.v2.schema.json:175`, `:198`): no client sends either.
- `reporter.notify` (`src/v2/envelope.ts:31`): no code reads it.

### Modality by surface

Y means the client sends it. A dash means it does not. "Sends" is the endpoint.

| | Web widget | iOS kit | macOS kit | Android kit | Mac capture | Android capture | Extension |
|---|---|---|---|---|---|---|---|
| Sends | v1 | v1 | v1 | v1 | v2 | v2 | v2 |
| Screenshot | Y [1] | Y [2] | Y [3] | Y [4] | Y [5] | Y [6] | Y [7] |
| Several screenshots | - [8] | 5 [9] | 5 [9] | 5 [10] | 5 | 5 | 5 [11] |
| Pins | Y | Y | Y | Y | Y | Y | Y |
| Drawing, burned in | Y [12] | Y [13] | Y [13] | Y [14] | Y | Y | Y [15] |
| Typed text | Y | Y | Y | Y | Y | Y | Y |
| Speech to text | - | Y [16] | - [16] | - | - | - | - |
| Raw audio | - | - | - | - | - | - | - |
| Video | - | - | - | - | - | - | - |
| Recent actions | - | - | - | - | - | - | - |
| Console, network | - | - | - | - | - | - | Y, opt-in [17] |
| Element under a pin | - | - | - | - | part [18] | - | Y [19] |
| View hierarchy | - | - | - | - | - | - | - |
| Files | - | - | - | - | - | - | - |
| Retry queue | - | - | - | - | Y [20] | same id [21] | Y [22] |

1. `client/feedback.js:466`. 2. `apple/Revision/Sources/Revision/UI/RevisionPresenter.swift:34`. 3. Same file, `:165`. 4. `android/revision/src/main/kotlin/com/artifact/revision/RevisionPresenter.kt:26`. 5. `apple/FeedbackCapture/Sources/ScreenCapturer.swift:32`. 6. `android/capture/src/main/kotlin/com/artifact/feedback/capture/CaptureService.kt:59`, or shared images. 7. `extension/src/background.js:134`. 8. One `image` field, `client/feedback.js:1076`. 9. `apple/Revision/Sources/Revision/Core/RevisionComment.swift:52`, when the relay's setting allows. 10. `android/core/src/main/kotlin/com/artifact/revision/v2/EnvelopeRules.kt:12`. 11. `extension/src/lib/envelope.js:9`. 12. `client/feedback.js:230`. 13. `apple/Revision/Sources/Revision/Core/RevisionImageEncoder.swift:11`. 14. `android/core/src/main/kotlin/com/artifact/revision/RevisionMarkup.kt:14`. 15. `extension/src/overlay/main.js:62`. 16. The listener compiles for iOS only, `RevisionListener.swift:1`; words become comment text and the audio is dropped. 17. `extension/src/recorder.js:38`, `:62`. 18. Only on a browser page when the extension answers, `apple/Revision/Sources/Revision/V2/LocalAgent.swift:136`; [#50](https://github.com/arfct/revision/issues/50) is open. 19. `extension/src/lib/selector.js:179`. 20. `apple/FeedbackCapture/Sources/Outbox.swift:7`. 21. A manual retry reuses the id, `android/core/src/main/kotlin/com/artifact/revision/v2/ReportDestination.kt:114`; nothing is queued. 22. `extension/src/lib/outbox.js:14`.

## What is missing for robust

**The return path.** No route receives anything from GitHub: the routes are `src/index.ts:63-68`, and `src/` contains no webhook handler. A report's status moves only through `POST /v2/reports/<id>/events` (`src/v2/reports.ts:224`) or an inbox decision (`src/store.ts:560`). The one GitHub status link points outward: setting `fixed` on the relay closes the issue (`src/destinations/github.ts:99-100`). People close issues on GitHub, so the relay never hears.

**The reporter is not told.** The receipt carries a status link (`src/v2/reports.ts:89`) and the page at `/r/<id>` takes a verdict. `client/feedback.js` never mentions `statusUrl`, so the widget's reporters never see it. Signed-in reporters: 0.

**Client reliability.** The widget has no queue and no id: a failed send shows "Try again" (`client/feedback.js:1090`), and the relay invents an id for version 1 (`src/v2/reports.ts:356`), so a retry after a lost answer files twice. The kits are the same. The widget keeps only the message text, and only across sign-in (`client/feedback.js:1209`). Android loses the draft there: [#49](https://github.com/arfct/revision/issues/49).

**Failure visibility.** A delivery that runs out of retries becomes a `failed` row and a log line (`src/destinations/index.ts:90`, `:96`). Nothing alerts.

**Tests.** CI runs `npm` type-check, lint and test only (`.github/workflows/ci.yml:25-27`). It runs no Swift, Gradle or extension test: [#9](https://github.com/arfct/revision/issues/9). No capture client has been tried on a device: [#44](https://github.com/arfct/revision/issues/44), [#47](https://github.com/arfct/revision/issues/47).

**Privacy and retention.** The policy says iOS audio is neither kept nor sent (`site/privacy.html:58`). Any uploaded audio breaks that sentence. Attachment bytes go after 30 days and the envelope stays (`src/store.ts:567`), so a transcript or console log in the envelope is kept without limit. There is no redaction step for words or logs, only for pixels.

**Limits and abuse.** These hold: 5 screenshots, 12 attachments and 25 MB a request (`src/v2/envelope.ts:9-15`), 10 reports per 10 minutes per address (`src/ratelimit.ts:3`), idempotent ids for version 2 (`src/store.ts:247`), and version 1 reports stored as version 2 (`src/v2/reports.ts:322`). The Worker reads each part into memory (`src/v2/reports.ts:63`), which is the reason video cannot simply be switched on.

## What multimodal means here

### Time is the missing axis, and version 2 cannot carry it yet

A tester says "this is too close" while circling a button. The report is useful only if "this" resolves to the button.

Version 2 has wall-clock times on attachments (`schema/report.v2.schema.json:266`) and on console, network and action entries (`:140`, `:164`, `:189`). It has none on annotations, no place for timed words, and drawings are burned into pixels (`:268`), so stroke times are gone. The extension writes whole seconds (`extension/src/lib/envelope.js:17-21`). iOS binds with thresholds of 0.6 to 4 seconds on the device's uptime clock (`SpeechAndInk.swift:30`, `:89-97`, `RevisionListener.swift:180`). Whole-second wall time is too coarse, and two wall clocks do not agree.

### The envelope gains one clock and a speech block

- `capture.startedAt`: the wall time of the clock's zero.
- `t`, in milliseconds since that zero, on attachments, annotations and action entries. Annotations also take `tEnd`.
- `speech`: `locale`, `engine`, `onDevice`, and `segments` of `{ t, d, text, annotation? }`.

The device resolves "this" to a mark, as iOS does now, and fills `annotation.text` and `annotation.target`. The times travel too, so the binding can be checked and redone.

This is additive in version 2. Nothing is removed and no field changes meaning, so stored reports and old clients are valid as they are. Every object has `additionalProperties: false` (`schema/report.v2.schema.json:6`), so a relay older than the client answers 400. The relay therefore ships first and names the feature in the settings the clients already read (`client/feedback.js:429`). A version 3 is needed only if a field changes meaning.

### Transcript, not audio

Audio stays on the device. Transcription runs there: Apple's `SpeechTranscriber` on iOS and macOS 26 ([Apple](https://developer.apple.com/documentation/speech/speechtranscriber)), Android's recognizer with offline preferred and per-word parts from API 34 ([Android](https://developer.android.com/reference/android/speech/SpeechRecognizer), [RecognitionPart](https://developer.android.com/reference/android/speech/RecognitionPart)), and `SpeechRecognition.processLocally` in browsers that have it ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)). A browser left to choose may send audio to a server, so the widget offers speech only when local recognition is available.

The case for uploading audio is real: it survives a bad transcript, and the relay could transcribe it with Workers AI ([whisper-large-v3-turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/), zero data retention, $0.000513 per audio minute). That assumes a listener. Agents cannot listen, GitHub takes only mp3 and wav ([GitHub](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files)), and bystanders' voices would sit in storage.

### Timed screenshots, not video

A screenshot is taken when speech starts and at each mark, as [#3](https://github.com/arfct/revision/issues/3) proposes. Video is refused today, would need streamed uploads past the Worker's 128 MB of memory ([Cloudflare](https://developers.cloudflare.com/workers/platform/limits/)), cannot be redacted with the tools the sheet has, and is not read by the agents this product feeds.

### No model summary in the relay

The title stays the first line (`src/v2/envelope.ts:277`). The agent that receives the report is the model. A relay summary would be a second text that can disagree with the reporter's.

### What an agent receives

Markdown from `src/agentformat.ts:324` with a new Timeline section, one line per moment: the time, the words, the mark and its element. Screenshots go as images and audio never goes. MCP has an audio content type ([schema](https://modelcontextprotocol.io/specification/2025-11-25/schema)); the plan does not depend on any agent using it.

## The version 1 clients move to version 2

The widget moves first, in one deploy. The relay serves the script (`src/index.ts:90`), so embedding pages change nothing. It gains a report id, the element under each pin (the extension's `targetFor`), a queue, and the status link.

The kits already contain version 2 builders, used by the capture apps. They switch their default send path and ship as app updates. `POST /v1/reports` stays served for installed builds; it already stores version 2.

## Phases

Closing the loop and completing the reports come before any new modality. A timeline on a report that nobody marks fixed changes no measure below.

### 0. Prove the clients

Close [#19](https://github.com/arfct/revision/issues/19), [#44](https://github.com/arfct/revision/issues/44), [#47](https://github.com/arfct/revision/issues/47), [#78](https://github.com/arfct/revision/issues/78) and [#9](https://github.com/arfct/revision/issues/9).

- Depends on: nothing. Phase 1 can run at the same time.
- Exit test: production holds one report from each of `revision-extension`, `feedback-capture-macos` and `feedback-capture-android`, sent from a real device, and CI fails when an Android or Swift test fails.

### 1. Close the loop

GitHub close, reopen, delete and comment reach the report, including a report accepted from the inbox, whose issue number is on its inbox entry (`src/inbox.ts:437`). The widget keeps the status link and lists the reporter's own reports with their status. A failed delivery posts to the team's channel.

- Depends on: a GitHub webhook secret; decision 1 and 2.
- Takes from #34: the batch status read and the "fixed" comment.
- Exit test: a script files a report against a scratch repo, closes the issue through GitHub's API, and reads `fixed` from `GET /v2/reports/<id>`; reopening returns it to `triaged`; a delivery forced to fail produces one channel message.

### 2. Complete reports from the widget and kits

The widget and kits send version 2, with ids, targets, a queue and a saved draft. Covers [#49](https://github.com/arfct/revision/issues/49) and [#50](https://github.com/arfct/revision/issues/50).

- Depends on: phase 0 for the kits; decision 5.
- Exit test: a browser test sends from the widget with the network off, then on, and finds exactly one report whose first annotation has a `target.selector`; the version 1 tests pass unchanged.

### 3. The clock, and the agent's view of it

Schema fields, relay validation, the Timeline section, and iOS sending what it already computes. Hosted MCP is re-cut here.

- Depends on: phase 2; [#44](https://github.com/arfct/revision/issues/44); decision 3.
- Exit test: a new fixture with speech validates; every existing file in `fixtures/v2/` still validates; its Markdown equals a golden file; on an iPhone, circling a control while naming it yields an annotation with the words, a `t`, and no audio attachment.

### 4. Speech and recent actions on the other surfaces

Local speech in the widget and the Android kit, the listener on macOS, a ring of recent taps, and a screenshot when speech starts. This is [#3](https://github.com/arfct/revision/issues/3).

- Depends on: phase 3; decision 4.
- Exit test per surface: the phase 3 device test, plus a report whose `context.actions` lists the last taps before the sheet opened.

### The two open pull requests

- **#33: close and re-cut in phase 3.** Main already holds its tool definitions and renderer (`src/mcp/tools.ts`, `src/agentformat.ts`), shared with the local relay (`scripts/build-client.mjs:63`). What remains is the route and server. Its own mirror duplicates `src/destinations/index.ts:130`.
- **#34: close, and take two pieces in phase 1.** Its verdict words are `works` and `broken`; main and 3 stored events use `works` and `still_broken` (`src/v2/reports.ts:179`). Build registration and compare wait until reports reach `fixed` at all.

### Deferred or cut

- Video: cut, for the reasons above.
- Uploaded audio and relay transcription: deferred until a surface with real use has no local recognizer.
- Model summaries: cut.
- View hierarchy attachments: deferred; a target on each pin covers the common case.
- Build compare, the Discord buttons in [#55](https://github.com/arfct/revision/issues/55), and the site work in [#56](https://github.com/arfct/revision/issues/56) and [#67](https://github.com/arfct/revision/issues/67): outside this plan. [#40](https://github.com/arfct/revision/issues/40) tracks them.

## Measures

Each is a count over `reports`, `report_events`, `report_attachments` or `deliveries`. Most of today's rows are tests, so phase 0 also marks test reports as tests, and later counts leave them out.

| Measure | Today |
|---|---|
| Reports sent as version 1 | 26 of 46 |
| Reports from the extension or a capture app | 0 |
| Reports with a pin | 1 of 46 |
| Reports with console data | 0 |
| Reports with recent actions | 0 |
| Reports past `new` | 2 of 46, both declined |
| Reports `fixed` or `verified` | 0; 20 of 34 issues filed from them are closed, 14 deleted |
| Reporter verdicts | 3 |
| Events by an agent | 0 |
| Signed-in reporters | 0 |
| Deliveries failed | 0 of 73 |
| Audio or video attachments | 0 |

Pins with a target and reports with speech have no value yet. The first was not measured and the second has no field.

## Risks, and what would reopen this

- **Too little use to learn from.** 46 reports, mostly tests. If phases 0 to 2 do not raise real reports, the later phases are built blind. That would stop the plan at phase 2.
- **Wrong automatic status.** An issue closed as a duplicate or by mistake would tell a reporter it is fixed. The mapping in decision 1 limits this; a verdict of `still_broken` reopens.
- **Local speech is uneven.** Browser support for `processLocally` and Android's on-device models vary by device and were not verified. If a surface with real use has neither, uploaded audio comes back as an opt-in per product.
- **The policy.** Sending transcripts from more clients, and keeping them in the envelope, needs the privacy page changed before phase 3 ships.
- **Agents that read audio or video.** If the agents this feeds start taking either, both cuts reopen.

## Decisions for Nicholas

1. **Does closing a GitHub issue change the report?** Default: yes. Closed as completed sets `fixed`, closed as not planned or deleted sets `declined`, closed as a duplicate sets `duplicate` when the other issue has a report and `declined` when it doesn't, reopened sets `triaged`. The other option, a person sets status on the relay, is today's behaviour and gives 0 fixed.
2. **How is an anonymous reporter told?** Default: the widget remembers its own reports on the device and shows their status, with the verdict buttons. No email is collected. The other option, sign-in required to hear back, reaches nobody today.
3. **Does audio ever leave the device?** Default: no, transcript only. Saying yes needs a new policy paragraph, a retention period for voices, and a transcription step on the relay.
4. **Video or timed screenshots?** Default: timed screenshots, with the limit kept at 5 until a real spoken session reaches it. Video needs streamed uploads, a player, and a way to redact.
5. **Does the widget switch to version 2 for every embedding page at once?** Default: yes, through the served script, with `/v1/reports` kept. The slower option is a second script path that pages opt into, which leaves the pages with real use on the poor format.
6. **#33 and #34.** Default: close both and re-cut the needed parts in phases 1 and 3. Rebasing them whole keeps a duplicate mirror and a verdict vocabulary that disagrees with stored data.

## Not verified

- Which browsers ship `processLocally`, and which containers `MediaRecorder` writes in each. MDN marks speech recognition as limited availability.
- Whether Android's offline recognizer returns word times on the devices Artifact tests with.
- Whether the Workers AI model returns word-level times. Its page lists a WebVTT output.
- Which coding agents pass audio content to their model.
