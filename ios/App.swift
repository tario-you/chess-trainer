// Open Chess on the phone: the built web app, served from the app's own folder as on the Mac (mac/main.swift).
// It works without a connection; progress goes to the same private repository when there is one.
import AVFoundation
import UIKit
import UniformTypeIdentifiers
import WebKit

@main final class App: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // a move's click never stops his music, and keeps quiet with the ring switch
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        return true
    }

    func application(_ app: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: nil, sessionRole: session.role)
        c.delegateClass = Scene.self
        return c
    }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let page = Page()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        window = UIWindow(windowScene: scene as! UIWindowScene)
        window?.rootViewController = page
        window?.makeKeyAndVisible()
    }

    // also after the phone's one question about the local network: only then can the Mac be reached
    func sceneDidBecomeActive(_ scene: UIScene) { page.web?.evaluateJavaScript("window.syncProgress?.()") }

    // what was played in the last seconds goes to GitHub before the phone puts the app to sleep
    func sceneDidEnterBackground(_ scene: UIScene) {
        var task = UIBackgroundTaskIdentifier.invalid
        let end = {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
        task = UIApplication.shared.beginBackgroundTask(expirationHandler: end)
        page.web.callAsyncJavaScript("await window.flushProgress?.()", in: nil, in: .page) { _ in end() }
    }
}

final class Page: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView!
    private let progress = Progress()
    private let explain = ExplainThere()

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(Files(), forURLScheme: scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsInlineMediaPlayback = true
        config.userContentController.addScriptMessageHandler(progress, contentWorld: .page, name: "progress")
        config.userContentController.addScriptMessageHandler(explain, contentWorld: .page, name: "explain")
        #if DEBUG
        // ios/check.sh plays the page with this
        if let js = ProcessInfo.processInfo.environment["CHECK_JS"] {
            config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
            config.userContentController.add(Said(), name: "check")
        }
        #endif
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isInspectable = true
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0x30 / 255, green: 0x2E / 255, blue: 0x2B / 255, alpha: 1)
        // the page keeps clear of the notch and the home bar itself
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        view = web
    }

    override func viewDidLoad() {
        web.load(URLRequest(url: URL(string: "\(scheme)://app/index.html#/train")!))
        NotificationCenter.default.addObserver(forName: GitHubKey.changed, object: nil, queue: .main) { [web] _ in
            web?.evaluateJavaScript("window.syncProgress?.()")
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // links to other sites open in the browser
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme == "http" || url.scheme == "https" else { return decisionHandler(.allow) }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "http" || url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    // the system ends a page that took too much memory while away
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

#if DEBUG
/// What the script of ios/check.sh has to say.
final class Said: NSObject, WKScriptMessageHandler {
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { print("phone:", m.body); fflush(stdout) }
}
#endif
