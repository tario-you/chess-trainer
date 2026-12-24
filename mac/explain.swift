// "Explain" under a puzzle: the page writes the question (src/features/puzzles/explain.ts) and Claude Code, signed in
// as it is on this Mac, answers it. It gets no tools, no settings and no project: words go in and words come out.
import Foundation
import WebKit

final class Explain: NSObject, WKScriptMessageHandlerWithReply {
    private var running: [String: Process] = [:]
    /// Longest an answer may take.
    private let limit = 90.0

    /// An app opened from the Dock has a bare PATH: the places Claude Code, and the node an npm install of it needs, live in.
    private static let folders: [String] = {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        let nvm = home + "/.nvm/versions/node"
        let nodes = ((try? FileManager.default.contentsOfDirectory(atPath: nvm)) ?? []).sorted { $0.compare($1, options: .numeric) == .orderedDescending }
        return [home + "/.local/bin", home + "/.claude/local", "/opt/homebrew/bin", "/usr/local/bin"] + nodes.map { "\(nvm)/\($0)/bin" } + [home + "/.volta/bin", home + "/.bun/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]
    }()

    /// `claude`, or `claude-plan` before it: a launcher of that name picks the account that has room left.
    private static func launcher() -> String? {
        #if CHECK
        if let stand = ProcessInfo.processInfo.environment["CHECK_CLAUDE"] { return stand }
        #endif
        for name in ["claude-plan", "claude"] {
            if let dir = folders.first(where: { FileManager.default.isExecutableFile(atPath: $0 + "/" + name) }) { return dir + "/" + name }
        }
        return nil
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == scheme, let body = m.body as? [String: Any] else { return replyHandler(nil, "refused") }
        if let id = body["stop"] as? String {
            stop(id)
            return replyHandler(nil, nil)
        }
        let web = m.webView
        run(body) { text in
            web?.callAsyncJavaScript("window.explainPart?.(id, text)", arguments: ["id": body["id"] as? String ?? "", "text": text], in: nil, in: .page)
        } done: { replyHandler($0, nil) }
    }

    func stop(_ id: String) { running.removeValue(forKey: id)?.terminate() }

    /// One question, from this Mac's page or the phone's: the answer so far at each new part, then the whole. On the main thread.
    func run(_ body: [String: Any], part: @escaping (String) -> Void, done: @escaping ([String: Any]) -> Void) {
        guard let id = body["id"] as? String, let ask = body["ask"] as? String, let system = body["system"] as? String else { return done(["why": "failed"]) }
        guard let path = Self.launcher() else { return done(["why": "missing"]) }

        let p = Process(), out = Pipe(), err = Pipe(), feed = Pipe()
        p.executableURL = URL(fileURLWithPath: path)
        p.arguments = ["-p", "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--effort", "low", "--tools", "", "--strict-mcp-config",
                       "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--fallback-model", "opus", "--system-prompt", system]
        let env = ProcessInfo.processInfo.environment
        p.environment = ["PATH": Self.folders.joined(separator: ":"), "HOME": FileManager.default.homeDirectoryForCurrentUser.path, "USER": NSUserName(), "LANG": "en_US.UTF-8", "TMPDIR": env["TMPDIR"] ?? "/tmp"]
        // a folder without a project, so nobody's instructions join the question
        p.currentDirectoryURL = Bundle.main.resourceURL
        p.standardOutput = out
        p.standardError = err
        p.standardInput = feed
        do { try p.run() } catch { return done(["why": "missing"]) }
        running[id] = p
        DispatchQueue.global().async {
            try? feed.fileHandleForWriting.write(contentsOf: Data(ask.utf8))
            try? feed.fileHandleForWriting.close()
        }
        let late = DispatchWorkItem { p.terminate() }
        DispatchQueue.global().asyncAfter(deadline: .now() + limit, execute: late)
        DispatchQueue.global().async {
            var problem = Data()
            let group = DispatchGroup()
            DispatchQueue.global().async(group: group) { problem = err.fileHandleForReading.readDataToEndOfFile() }
            var rest = Data(), text = "", good = false, said = ""
            while case let d = out.fileHandleForReading.availableData, !d.isEmpty {
                rest += d
                while let end = rest.firstIndex(of: 10) {
                    let line = rest[rest.startIndex..<end]
                    rest = Data(rest[(end + 1)...])
                    guard let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
                    if let e = o["event"] as? [String: Any], let delta = e["delta"] as? [String: Any], let more = delta["text"] as? String {
                        text += more
                        let now = text
                        DispatchQueue.main.async { part(now) }
                    } else if o["type"] as? String == "result" {
                        good = o["is_error"] as? Bool == false
                        said = o["result"] as? String ?? ""
                    }
                }
            }
            p.waitUntilExit()
            group.wait()
            late.cancel()
            let words = said + String(decoding: problem, as: UTF8.self)
            let out = words.range(of: "authenticat|log ?in|sign(ed)? ?(in|out)|oauth", options: [.regularExpression, .caseInsensitive]) != nil
            DispatchQueue.main.async {
                self.running[id] = nil
                done(good && !said.isEmpty ? ["text": said] : ["why": out ? "signedOut" : "failed", "said": String(words.prefix(300))])
            }
        }
    }
}
