// The key the phone saves progress with: one the user makes on github.com for the progress repositories alone,
// kept in the phone's Keychain. Other apps of theirs signed by the same team read the same key.
import AuthenticationServices
import SwiftUI

enum GitHubKey {
    static let repos = ["chess-progress", "shelf-progress"]
    static let changed = Notification.Name("GitHubKeyChanged")
    #if DEBUG
    // a check on this Mac stands in for GitHub's door; the key is then only a word
    static let api = ProcessInfo.processInfo.environment["GITHUB_API"] ?? "https://api.github.com/"
    #else
    static let api = "https://api.github.com/"
    #endif

    private static var item: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "github", kSecAttrAccount: "progress"]
    }

    static func read() -> String? {
        #if DEBUG
        if ProcessInfo.processInfo.environment["GITHUB_API"] != nil { return "check" }
        #endif
        var out: AnyObject?
        let ask = item.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(decoding: d, as: UTF8.self)
    }

    static func save(_ key: String) {
        SecItemDelete(item as CFDictionary)
        // readable while the phone is locked after its first unlock: a sync may end in the background
        let add = item.merging([kSecValueData: Data(key.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlock]) { $1 }
        SecItemAdd(add as CFDictionary, nil)
        NotificationCenter.default.post(name: changed, object: nil)
    }

    /// nil when it opens every repository this app needs, else what is wrong with it.
    static func problem(_ key: String, repo: String) async -> String? {
        func get(_ path: String) async -> (Int, [String: Any]) {
            var r = URLRequest(url: URL(string: api + path)!)
            r.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
            guard let (d, h) = try? await URLSession.shared.data(for: r) else { return (0, [:]) }
            return ((h as? HTTPURLResponse)?.statusCode ?? 0, (try? JSONSerialization.jsonObject(with: d) as? [String: Any]) ?? [:])
        }
        let me = await get("user")
        guard me.0 != 0 else { return "No connection to GitHub." }
        guard me.0 == 200, let login = me.1["login"] as? String else { return "GitHub does not take this key." }
        let found = await get("repos/\(login)/\(repo)")
        guard found.0 == 200 else { return "This key does not open \(repo). Pick it under Repository access." }
        guard (found.1["permissions"] as? [String: Bool])?["push"] == true else { return "This key can read \(repo) but not save to it." }
        return nil
    }

    @MainActor static func ask() {
        guard let top = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow?.rootViewController }).first, top.presentedViewController == nil else { return }
        top.present(UIHostingController(rootView: ConnectGitHub(repo: Bundle.main.object(forInfoDictionaryKey: "ProgressRepo") as? String ?? repos[0]) { top.dismiss(animated: true) }), animated: true)
    }
}

/// Two taps on GitHub and one here.
struct ConnectGitHub: View {
    let repo: String
    let close: () -> Void
    @State private var said: String?
    @State private var busy = false
    @State private var page = GitHubPage()

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("Save to GitHub").font(.largeTitle.bold())
            Text("Your phone and your Mac keep the same progress in your private \(repo).").foregroundStyle(.secondary)
            step(1, "Make a key on GitHub. Under Repository access, pick Only select repositories: \(GitHubKey.repos.formatted()). Then Generate token, and copy it.")
            Button { page.open() } label: { Text("Open GitHub").frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).controlSize(.large)
            step(2, "Close the page and paste the key.")
            PasteButton(payloadType: String.self) { strings in Task { @MainActor in await take(strings.first ?? "") } }.controlSize(.large).disabled(busy)
            if let said { Text(said).foregroundStyle(.red) }
            Spacer()
            Button("Not now", action: close).frame(maxWidth: .infinity)
        }
        .padding(24)
    }

    private func step(_ n: Int, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) { Text("\(n)").font(.headline); Text(text) }
    }

    @MainActor private func take(_ pasted: String) async {
        let key = pasted.trimmingCharacters(in: .whitespacesAndNewlines)
        guard key.hasPrefix("github_pat_") else { return said = "That is not a key. It starts with github_pat_." }
        busy = true
        defer { busy = false }
        said = await GitHubKey.problem(key, repo: repo)
        guard said == nil else { return }
        GitHubKey.save(key)
        close()
    }
}

/// GitHub's own page for a new key, filled in, with the sign-in Safari already has.
final class GitHubPage: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    func open() {
        var u = URLComponents(string: "https://github.com/settings/personal-access-tokens/new")!
        u.queryItems = [.init(name: "name", value: "My phone"), .init(name: "description", value: "Saves progress from my phone"), .init(name: "expires_in", value: "none"), .init(name: "contents", value: "write")]
        session = ASWebAuthenticationSession(url: u.url!, callbackURLScheme: "openchess-key") { _, _ in }
        session?.presentationContextProvider = self
        session?.start()
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
    }
}
