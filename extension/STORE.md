# Chrome Web Store listing

The text for the extension's item in the Chrome Web Store dashboard. Update it here when the listing changes. The IDs are in `extension/store.json`.

## Description

Revision takes a screenshot of the visible part of the page you are on and lets you mark it up. Open it from the toolbar button, the page's right-click menu, or its keyboard shortcut.

Mark the screenshot:
- Click an element to pin a numbered comment to it, or drag to comment on an area.
- Draw with the pen or a box.
- Use Redact to black out what you don't want to share.
- Add up to 5 screenshots to one report.

With no account and nothing set up, you can copy the marked image, save it as a PNG, or save the whole report as a PDF. Nothing leaves your computer when you do.

Sending is optional. You set it up in the extension's options. A report can go to:
- an agent on your computer, through a local relay that you start and pair with a code, or
- a hosted Revision relay whose address you type in, after you sign in with GitHub.
There is no default relay. Until you set one up, reports are sent nowhere.

A report you send holds your message and comments, the screenshots, the element under each pin, the page's address and title, your browser, locale and time zone, and up to 100 of the page's request lines (address, status, duration; no query string unless the relay's product keeps it). 'What is sent' in the panel lists this before you send.

Recording is a separate switch, 'Record errors on this site'. It keeps the page's last 200 console entries and last 100 request lines inside the page, and adds them to reports you send from that site. It is off until you turn it on for one site, and the extension asks Chrome for access to that site first. It records no headers and no request or response bodies.

Chrome keeps extensions out of its own pages, such as chrome:// pages and the Chrome Web Store, so those can't be marked up.

## Single purpose

Revision has one purpose: making a marked-up screenshot of the web page the user is looking at, to report something about that page. The user opens it on a page. It captures the visible part of the tab, and the user adds comment pins, areas, pen strokes, boxes and redactions. The result is copied or saved as an image or a PDF, or sent as a report to an agent on the user's computer or to a hosted relay the user has set up. Every other part serves that report. The element under each pin, the page's address and the browser details say what the screenshot shows. The optional per-site recording adds the page's recent console entries and request lines to a report. The options page sets where reports go.

## Permission justifications

### `activeTab`

The extension does nothing on a page until the user clicks its toolbar button, picks its context menu item or presses its shortcut. activeTab then lets it take a screenshot of the visible part of that tab with tabs.captureVisibleTab (src/background.js:91), read that tab's address to know which site the report is about (background.js:109), and load the annotation overlay into the tab (background.js:155). 'Add another' in the overlay takes one more screenshot of the same tab (background.js:358). Because activeTab covers this, the extension asks for no host permission at install and has no standing access to any site.

### `scripting`

scripting.executeScript loads the packaged annotation overlay, build/overlay.js, into the tab the user invoked the extension on (src/background.js:155). Two small packaged functions run in that tab's main world: one opens the page's own Revision sheet when the page embeds one and the user pressed the shortcut (background.js:119), and one reads the React component name of the element the user pinned, on development builds (background.js:287, 367). When the user turns on 'Record errors on this site', scripting.registerContentScripts registers the packaged build/recorder.js for that one origin, after the user grants that origin, and executeScript starts it in that site's open tabs (background.js:252 to 268). Turning recording off unregisters it (background.js:273). Every script is in the package. None is fetched.

### `storage`

storage.local holds the user's settings and unsent work: the hosted relay's address, the GitHub token and login from sign-in (src/options.js:74), whether the local relay is on, its port and its pairing token (src/lib/settings.js:48), the destination last chosen for each site (src/background.js:350, 362), the list of sites with recording on (background.js:262), a 10 minute cache of the relay's product list (src/lib/products.js:62), and reports that are waiting to be sent again (src/lib/outbox.js:102). storage.session holds a pairing in progress, the retry step and a random id for this browser session (src/lib/local.js:109, 186; background.js:60). Access is set to trusted contexts only, so content scripts can't read it (background.js:22). storage.sync is not used.

### `contextMenus`

One menu item, 'Send feedback on this page', in the page's right-click menu (src/background.js:25). Choosing it does the same as clicking the toolbar button: it captures the tab and opens the annotation overlay (background.js:33). The extension adds no other menu items.

### `alarms`

Two alarms. 'mac-link' looks for Revision for Mac again after it quits or updates, once the user has connected it. 'outbox-retry' is for reports. When a report the user sent could not be delivered, because the relay was unreachable or busy, the report is kept in storage and the alarm wakes the service worker to try again after 30 seconds, 2 minutes, 10 minutes and then every 30 minutes (background.js:19, 69, 71). The alarm is also set when a report is queued, in case Chrome stops the worker before the send finishes (background.js:352). It is cleared when nothing is waiting (background.js:59). The alarm does nothing else.

### `nativeMessaging` (optional)

Connects the extension to Revision for Mac, our own app on the same computer. It is not granted at install. Chrome asks for it when the user clicks 'Connect to Revision for Mac' in options, which appears only on a Mac. The extension then opens a port to one host, com.artifact.revision, a helper inside the app (src/lib/mac.js). It tells the app its version and its keyboard shortcut, so the two don't answer the same keys. When the user clicks the extension, it can ask the app to capture a page Chrome keeps extensions out of, or give a waiting app the page's address, title and the elements under the app's pins. 'Disconnect' in options ends it.

### Host permissions

The extension has no host permission at install. Both entries are optional and are requested from a user's click, one origin at a time.

http://127.0.0.1/*: requested when the user clicks Turn on for 'Agent on this computer' in options, for one port only, 7384 unless the user changes it (src/options.js:133, 195; src/lib/settings.js:57). The service worker uses it to send reports to the user's local relay (src/lib/local.js:34). Turn off removes it (options.js:192).

<all_urls>: never requested as a whole. It is listed because the origins can't be known in advance. One origin is requested when the user types a hosted relay's address, so the service worker can send reports to it (options.js:219; src/lib/outbox.js:86). One origin is requested when the user turns on 'Record errors on this site', so the recorder can run on that site (src/permit.js:20; src/background.js:258). Turning recording off removes that origin (background.js:278).

## Remote code

No, the package runs no remotely hosted code. Evidence: the three extension pages load only packaged modules (src/options.html:74, src/permit.html:19, src/notice.html:12). The service worker is a packaged module (manifest.json:10). The two injected scripts are packaged files, build/overlay.js and build/recorder.js (src/background.js:155, 258, 265), bundled from src/ by esbuild at build time (scripts/build.mjs:10 to 19). scripts/pack.mjs:26 to 30 zips only manifest.json, icons/, src/ and build/. A search of src/, build/ and client/page-theme.js found no eval, no new Function, no importScripts, no dynamic import() and no script element with a remote src. src/pages.css and the overlay's style have no remote url() or @import. The functions passed to scripting.executeScript are defined in the package (background.js:120, 287). Every fetch reads or sends JSON or form data and none of the answers is executed (src/lib/local.js:34, src/lib/products.js:22, src/lib/outbox.js:86, src/options.js:14, 43, 224). The overlay does read script[src] addresses on the page, only to see whether the page embeds Revision (src/lib/context.js:69 to 77); it loads none of them.

## Data use

Checked against the code. A category is disclosed when the extension handles that data or sends it to a relay the user set.

- **Personally identifiable information: yes.** After GitHub sign-in the extension looks up and stores the user's GitHub login, and the GitHub token that goes with each request names the user to the hosted relay. The free-text message and comments can hold anything the user types. The envelope itself carries no name or email. Doubtful only because all of it goes to a relay the user chose, not to a fixed server. Disclose.
- **Health information: no.** No code reads or looks for health data. It can only appear inside a screenshot or element text of a page the user chose to capture, which the website content category covers. Tick it if you want the most conservative reading.
- **Financial and payment information: no.** No code reads payment fields, card numbers or transactions. Same case as health: it can only appear in a screenshot or element text the user captured. Network lines carry no bodies or headers. Tick it if you want the most conservative reading.
- **Authentication information: yes.** The extension stores a GitHub token from the device sign-in and sends it to the hosted relay the user set, with each product lookup and each report, and once to api.github.com to read the login. It also stores a pairing token for the local relay and sends it to 127.0.0.1. Credentials in a recorded request URL are removed, and no passwords or headers are read.
- **Personal communications: no.** No code reads mail, messages or chats. They can appear only when the user captures a page that shows them, in the screenshot or in up to 500 characters of a pinned element's text. The user's own message and comments are the report, not a communication the extension intercepts. Tick it if you want the most conservative reading.
- **Location: yes.** No GPS and no geolocation API. A sent report does carry the browser's time zone and locale, which place the user by region, and any request to a hosted relay shows it the user's IP address. Chrome lists region and IP address under location, so disclose.
- **Web history: yes.** There is no browsing log and no use of the history or tabs permission. But a sent report holds the page's full address, title and capture time. Opening the overlay sends the page's origin to the local relay when paired and to the hosted relay when signed in, before anything is sent as a report. The extension also stores, per site, the last destination chosen and the list of sites with recording on. It covers only pages the user invoked it on. Disclose.
- **User activity: yes.** Chrome names network monitoring under this category. Every sent report holds up to 100 request lines from the page's Resource Timing buffer. With recording on for a site, the recorder wraps console, fetch and XMLHttpRequest in the page and keeps the last 200 console entries and 100 request lines, which go into reports sent from that site. No clicks, mouse positions, scrolling or keystrokes on the page are recorded; pointer events are read only on the overlay's own canvas.
- **Website content: yes.** This is the product. A report holds screenshots of the visible tab, the pinned element's selector, role, accessible name, id or data-testid and up to 500 characters of its text, the page title, values of the page's feedback: meta tags, and console text when recording is on. Reports wait in chrome.storage.local and go to the local relay, the hosted relay, or both.

## Test instructions

No account or relay is needed. Open an https page such as https://example.com and click the Revision toolbar button. A screenshot of the page opens with a panel. Click the screenshot, type a comment, press Save. Try Pen, Box and Redact. Then use Copy image, Save to file and Save as PDF. Send stays disabled because no destination is set up. Optional: tick 'Record errors on this site' and press Allow. On chrome://extensions the button shows a notice instead.

## Screenshots

From `extension/screenshots/`, in this order: `overlay.png`, `pdf.png`, `send-both.png`.

## Privacy policy

https://revision.fyi/privacy
