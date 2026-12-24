// Progress in a private GitHub repository of the user's own: the page asks (src/sync/github.ts), and the `gh`
// command they are signed in with carries it. No token is read or kept, and the page reaches that one repository only.
import Foundation
import WebKit

final class Progress: NSObject, WKScriptMessageHandlerWithReply {
    let name = "chess-progress"
    let branch = ProcessInfo.processInfo.environment["CHECK_BRANCH"] ?? "main"
    private var repo: String?
    private let queue = DispatchQueue(label: "progress", attributes: .concurrent)

    /// One gh call: the HTTP status (0 when gh is missing, signed out or offline) and the body.
    private func gh(_ args: [String], input: String? = nil) -> (Int, String) {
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

    /// The repository, made (private) the first time.
    private func open() -> (Int, String) {
        if repo == nil {
            let (status, login) = gh(["user", "--jq", ".login"])
            guard status == 200 else { return (status, login) }
            let full = login.trimmingCharacters(in: .whitespacesAndNewlines) + "/" + name
            let found = gh(["repos/" + full, "--jq", ".full_name"])
            if found.0 == 404 {
                let made = gh(["user/repos", "-X", "POST", "-f", "name=" + name, "-F", "private=true", "-F", "auto_init=true", "-f", "description=My chess training progress, kept up to date by Open Chess"])
                guard made.0 == 200 else { return made }
            } else if found.0 != 200 {
                return found
            }
            repo = full
        }
        return (200, "{\"repo\":\"\(repo!)\",\"branch\":\"\(branch)\"}")
    }

    private func answer(_ m: [String: Any]) -> (Int, String) {
        if m["open"] != nil { return open() }
        guard let repo, let method = m["method"] as? String, let path = m["path"] as? String,
              ["GET", "POST", "PATCH"].contains(method),
              path.range(of: #"^(contents/\w+\.json\?ref=[0-9a-f]+|git/(ref|refs)/heads/[\w-]+|git/refs|git/trees|git/commits(/[0-9a-f]+)?)$"#, options: .regularExpression) != nil
        else { return (0, "refused") }
        var args = ["repos/\(repo)/\(path)", "-X", method]
        if path.hasPrefix("contents/") { args += ["-H", "Accept: application/vnd.github.raw+json"] }
        let body = m["body"] as? String
        if body != nil { args += ["--input", "-"] }
        return gh(args, input: body)
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == scheme, let body = m.body as? [String: Any] else { return replyHandler(nil, "refused") }
        queue.async {
            let (status, text) = self.answer(body)
            DispatchQueue.main.async { replyHandler(["status": status, "body": text], nil) }
        }
    }
}
