import Foundation

// The native messaging host. Chrome starts it, with the extension's origin as the first
// argument, when the extension connects, and closes its input when the extension goes. It
// passes messages between Chrome and the running app, and reads none of them. Without the
// app it ends, which tells the extension that the app isn't running. It never opens the app.

signal(SIGPIPE, SIG_IGN)

guard CommandLine.arguments.dropFirst().first == ExtensionWire.origin else {
    FileHandle.standardError.write(Data("Only the Revision extension in a browser starts this.\n".utf8))
    exit(2)
}
guard let app = ExtensionWire.open(ExtensionWire.socket(in: ExtensionWire.support).path, connect), ExtensionWire.isOwn(app) else { exit(1) }

@Sendable func pass(from source: Int32, to target: Int32) -> Never {
    while let message = try? ExtensionWire.read(source), (try? ExtensionWire.write(message, to: target)) != nil {}
    exit(0)
}
Thread.detachNewThread { pass(from: app, to: STDOUT_FILENO) }
pass(from: STDIN_FILENO, to: app)
