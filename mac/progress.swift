// Progress in a private GitHub repository of the user's own: the page asks (src/sync/github.ts). On the Mac the `gh`
// command they are signed in with carries it, and no token is read or kept; the phone goes through the Mac app when it is
// near (ios/Mac.swift), else a key they made for this one repository does (ios/GitHubKey.swift). The page reaches that
// repository only.
import Foundation
import WebKit

final class Progress: NSObject, WKScriptMessageHandlerWithReply {
    let name = "chess-progress"
    let branch = ProcessInfo.processInfo.environment["CHECK_BRANCH"] ?? "main"
    private var repo: String?
    private let queue = DispatchQueue(label: "progress", attributes: .concurrent)

    #if os(macOS)
    /// One call: the HTTP status (0 when gh is missing, signed out or offline) and the body.
    private func send(_ method: String, _ path: String, raw: Bool = false, input: String? = nil) -> (Int, String) {
        let args = [path, "-X", method] + (raw ? ["-H", "Accept: application/vnd.github.raw+json"] : []) + (input == nil ? [] : ["--input", "-"])
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        guard let path = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", home + "/.local/bin/gh"].first(where: FileManager.default.isExecutableFile) else {
            return (0, "gh is not installed")
        }
        let p = Process(), out = Pipe(), err = Pipe(), feed = Pipe()
        p.executableURL = URL(fileURLWithPath: path)
        p.arguments = ["api"] + args
        p.environment = ProcessInfo.processInfo.environment.merging(["GH_PROMPT_DISABLED": "1", "NO_COLOR": "1"]) { $1 }
        p.standardOutput = out
        p.standardError = err
        p.standardInput = feed
        do { try p.run() } catch { return (0, error.localizedDescription) }
        // read both ends while writing: a large file fills the pipes
        DispatchQueue.global().async {
            if let input { try? feed.fileHandleForWriting.write(contentsOf: Data(input.utf8)) }
            try? feed.fileHandleForWriting.close()
        }
        var problem = Data()
        let group = DispatchGroup()
        DispatchQueue.global().async(group: group) { problem = err.fileHandleForReading.readDataToEndOfFile() }
        let body = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        group.wait()
        p.waitUntilExit()
        if p.terminationStatus == 0 { return (200, body) }
        // "gh: Not Found (HTTP 404)"
        let said = String(decoding: problem, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        let code = said.range(of: #"HTTP \d{3}"#, options: .regularExpression).flatMap { Int(said[$0].suffix(3)) }
        return code.map { ($0, body) } ?? (0, said)
    }
    #else
    /// One call: the HTTP status (0 when offline or without a key) and the body.
    private func send(_ method: String, _ path: String, raw: Bool = false, input: String? = nil) -> (Int, String) {
        guard let key = GitHubKey.read() else { return (0, "not connected") }
        var r = URLRequest(url: URL(string: GitHubKey.api + path)!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        r.httpMethod = method
        r.httpBody = input.map { Data($0.utf8) }
        r.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        r.setValue(raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", forHTTPHeaderField: "Accept")
        var answer = (0, "offline")
        let done = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: r) { data, response, _ in
            if let h = response as? HTTPURLResponse { answer = (h.statusCode, String(decoding: data ?? Data(), as: UTF8.self)) }
            done.signal()
        }.resume()
        done.wait()
        return answer
    }

    /// The Mac's answer when it is near and has one. A sync keeps to the way its first question found.
    private var near = false
    private func mac(_ m: [String: Any]) -> (Int, String)? {
        guard m["all"] != nil || near else { return nil }
        var said: (Int, String)?
        let done = DispatchSemaphore(value: 0)
        let asked = Mac("progress", m, limit: 60) { a in
            if case .reply(let r) = a, let status = r["status"] as? Int, let body = r["body"] as? String { said = (status, body) }
            done.signal()
        }
        if asked != nil { done.wait() }
        // a Mac that is there but cannot reach GitHub is as good as none
        near = said.map { $0.0 != 0 } ?? false
        return near ? said : nil
    }
    #endif

    private func field(_ name: String, _ json: String) -> String? {
        (try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])?[name] as? String
    }

    /// The repository, made (private) the first time.
    private func open() -> (Int, String) {
        if repo == nil {
            let me = send("GET", "user")
            guard me.0 == 200, let login = field("login", me.1) else { return me.0 == 200 ? (0, "no login") : me }
            let full = login + "/" + name
            let found = send("GET", "repos/" + full)
            if found.0 == 404 {
                #if os(macOS)
                let made = send("POST", "user/repos", input: "{\"name\":\"\(name)\",\"private\":true,\"auto_init\":true,\"description\":\"My chess training progress, kept up to date by Open Chess\"}")
                guard made.0 == 200 else { return made }
                #else
                return (403, "this key does not open " + name)
                #endif
            } else if found.0 != 200 {
                return found
            }
            repo = full
        }
        return (200, "")
    }

    /// The newest commit and the files in it, asked for at the same time; no files when it is the one the page knows.
    private func all(_ known: String, _ names: [String]) -> (Int, String) {
        if case let opened = open(), opened.0 != 200 { return opened }
        var out: [String: Any] = ["repo": repo!, "branch": branch, "head": NSNull(), "files": [String: String]()]
        let ref = send("GET", "repos/\(repo!)/git/ref/heads/\(branch)")
        // a repository, or a branch of a check, without a commit yet
        guard ref.0 == 200 || ref.0 == 404 || ref.0 == 409 else { return ref }
        if ref.0 == 200 {
            guard let o = (try? JSONSerialization.jsonObject(with: Data(ref.1.utf8)) as? [String: Any])?["object"] as? [String: Any], let head = o["sha"] as? String else { return (0, "no commit") }
            out["head"] = head
            let wanted = head == known ? [] : names.filter { $0.range(of: #"^\w+$"#, options: .regularExpression) != nil }
            var got = [(Int, String)](repeating: (0, ""), count: wanted.count)
            let lock = NSLock()
            DispatchQueue.concurrentPerform(iterations: wanted.count) { i in
                let r = send("GET", "repos/\(repo!)/contents/\(wanted[i]).json?ref=\(head)", raw: true)
                lock.withLock { got[i] = r }
            }
            if let bad = got.first(where: { $0.0 != 200 && $0.0 != 404 }) { return bad }
            out["files"] = Dictionary(uniqueKeysWithValues: zip(wanted, got).filter { $1.0 == 200 }.map { ($0, $1.1) })
        }
        guard let d = try? JSONSerialization.data(withJSONObject: out) else { return (0, "unreadable") }
        return (200, String(decoding: d, as: UTF8.self))
    }

    private func answer(_ m: [String: Any]) -> (Int, String) {
        #if os(iOS)
        if m["connect"] != nil {
            DispatchQueue.main.async { GitHubKey.ask() }
            return (200, "")
        }
        if let said = mac(m) {
            // the page offers the key while there is none, for the days away from the Mac
            guard m["all"] != nil, said.0 == 200, GitHubKey.read() == nil, said.1.hasPrefix("{") else { return said }
            return (200, "{\"key\":false," + said.1.dropFirst())
        }
        #endif
        if let known = m["all"] as? String { return all(known, m["names"] as? [String] ?? []) }
        // asked on behalf of a phone, or of a page whose Mac went away in the middle: nobody opened it here yet
        if repo == nil, case let opened = open(), opened.0 != 200 { return opened }
        guard let repo, let method = m["method"] as? String, let path = m["path"] as? String,
              ["GET", "POST", "PATCH"].contains(method),
              path.range(of: #"^(git/refs/heads/[\w-]+|git/refs|git/trees|git/commits(/[0-9a-f]+)?)$"#, options: .regularExpression) != nil
        else { return (0, "refused") }
        return send(method, "repos/\(repo)/\(path)", raw: path.hasPrefix("contents/"), input: m["body"] as? String)
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == scheme, let body = m.body as? [String: Any] else { return replyHandler(nil, "refused") }
        reply(body) { r in DispatchQueue.main.async { replyHandler(r, nil) } }
    }

    func reply(_ body: [String: Any], then: @escaping ([String: Any]) -> Void) {
        queue.async {
            let (status, text) = self.answer(body)
            then(["status": status, "body": text])
        }
    }
}
