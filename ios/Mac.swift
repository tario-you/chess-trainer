// The Mac app on the same Wi-Fi (mac/phone.swift): it carries this phone's progress to GitHub and has puzzles explained.
import Network
import WebKit

final class Mac {
    enum Answer {
        case reply([String: Any])
        /// nobody there: another Wi-Fi, the Mac asleep or its app closed
        case away
        /// it was there and went quiet
        case lost
    }

    private static let link = Link.read(Bundle.main.url(forResource: "link", withExtension: "json"))
    private static let queue = DispatchQueue(label: "mac")
    private let connection: NWConnection
    private var done: ((Answer) -> Void)?
    private var there = false

    /// One question. nil when this build knows no Mac.
    @discardableResult init?(_ to: String, _ body: [String: Any], limit: Double, part: ((String) -> Void)? = nil, done: @escaping (Answer) -> Void) {
        guard let link = Self.link else { return nil }
        let p = link.parameters
        p.prohibitedInterfaceTypes = [.cellular]
        connection = NWConnection(host: NWEndpoint.Host(link.host), port: NWEndpoint.Port(rawValue: link.port)!, using: p)
        self.done = done
        connection.stateUpdateHandler = { [self] state in
            switch state {
            case .ready:
                there = true
                connection.say(["to": to, "body": body])
                listen(part)
            case .failed: end(.away)
            default: break
            }
        }
        connection.start(queue: Self.queue)
        Self.queue.asyncAfter(deadline: .now() + 4) { [self] in if !there { end(.away) } }
        Self.queue.asyncAfter(deadline: .now() + limit) { [weak self] in self?.end(.lost) }
    }

    func stop() { Self.queue.async { self.end(.lost) } }

    private func listen(_ part: ((String) -> Void)?) {
        connection.hear { [self] m in
            if let r = m?["reply"] as? [String: Any] { return end(.reply(r)) }
            guard let text = m?["part"] as? String else { return end(.lost) }
            part?(text)
            listen(part)
        }
    }

    private func end(_ a: Answer) {
        guard let done else { return }
        self.done = nil
        connection.stateUpdateHandler = nil
        connection.cancel()
        done(there || a.isReply ? a : .away)
    }
}

private extension Mac.Answer {
    var isReply: Bool { if case .reply = self { true } else { false } }
}

/// "Explain" on the phone: the Mac's answer, a part at a time as there (mac/explain.swift).
final class ExplainThere: NSObject, WKScriptMessageHandlerWithReply {
    private var running: [String: Mac] = [:]

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == scheme, let body = m.body as? [String: Any] else { return replyHandler(nil, "refused") }
        if let id = body["stop"] as? String {
            running.removeValue(forKey: id)?.stop()
            return replyHandler(nil, nil)
        }
        guard let id = body["id"] as? String else { return replyHandler(nil, "refused") }
        let web = m.webView
        let asked = Mac("explain", body, limit: 100) { text in
            DispatchQueue.main.async { web?.callAsyncJavaScript("window.explainPart?.(id, text)", arguments: ["id": id, "text": text], in: nil, in: .page) }
        } done: { a in
            DispatchQueue.main.async {
                self.running[id] = nil
                switch a {
                case .reply(let r): replyHandler(r, nil)
                case .away: replyHandler(["why": "away"], nil)
                case .lost: replyHandler(["why": "failed"], nil)
                }
            }
        }
        guard let asked else { return replyHandler(["why": "away"], nil) }
        running[id] = asked
    }
}
