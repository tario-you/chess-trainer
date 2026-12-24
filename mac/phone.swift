// The phone near this Mac: what its page asks of `progress` and `explain` is answered here, by the same two and within the
// same limits as for this Mac's own page. Without the key file (mac/link.swift) nothing listens.
import Foundation
import Network

final class Phone {
    private let link: Link
    private let progress: Progress
    private let explain: Explain
    /// Something the phone sent is on GitHub now.
    private let saved: () -> Void
    private let queue = DispatchQueue(label: "phone")
    private var listener: NWListener?

    init?(progress: Progress, explain: Explain, saved: @escaping () -> Void) {
        var file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Open Chess/link.json")
        #if CHECK
        // a check has a key and a port of its own, and is reached from this Mac alone
        guard let own = ProcessInfo.processInfo.environment["CHECK_LINK"] else { return nil }
        file = URL(fileURLWithPath: own)
        #endif
        guard let link = Link.read(file) else { return nil }
        (self.link, self.progress, self.explain, self.saved) = (link, progress, explain, saved)
        listen()
    }

    private func listen() {
        let p = link.parameters
        p.allowLocalEndpointReuse = true
        p.acceptLocalOnly = true
        #if CHECK
        p.requiredInterfaceType = .loopback
        #endif
        guard let l = try? NWListener(using: p, on: NWEndpoint.Port(rawValue: link.port)!) else { return }
        l.newConnectionHandler = { [weak self] in self?.take($0) }
        l.stateUpdateHandler = { [weak self, weak l] state in
            guard case .failed(let e) = state else { return }
            // the app it replaces may hold the port a moment longer
            NSLog("phone: %@", "\(e)")
            l?.cancel()
            self?.queue.asyncAfter(deadline: .now() + 5) { self?.listen() }
        }
        l.start(queue: queue)
        listener = l
    }

    private func take(_ c: NWConnection) {
        let silent = DispatchWorkItem { c.cancel() }
        queue.asyncAfter(deadline: .now() + 15, execute: silent)
        c.start(queue: queue)
        c.hear { [self] m in
            silent.cancel()
            guard let m, let body = m["body"] as? [String: Any] else { return c.cancel() }
            switch m["to"] as? String {
            case "progress":
                progress.reply(body) { r in
                    c.say(["reply": r]) { c.cancel() }
                    let wrote = body["method"] as? String == "PATCH" || body["path"] as? String == "git/refs"
                    if wrote, r["status"] as? Int == 200 { DispatchQueue.main.async(execute: self.saved) }
                }
            case "explain":
                guard let id = body["id"] as? String else { return c.cancel() }
                // the phone hangs up when nobody waits for the answer any more
                c.hear { _ in DispatchQueue.main.async { self.explain.stop(id) } }
                DispatchQueue.main.async {
                    self.explain.run(body, part: { c.say(["part": $0]) }) { r in c.say(["reply": r]) { c.cancel() } }
                }
            default: c.cancel()
            }
        }
    }
}
