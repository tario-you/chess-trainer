// Open Chess as a Mac app: the built web app in a window, served from the app's own folder.
// No server and no account; progress is kept by the web view, in ~/Library/WebKit/com.tarioyou.openchess.
import AppKit
import UniformTypeIdentifiers
import WebKit

let scheme = "openchess"

final class Files: NSObject, WKURLSchemeHandler {
    let root = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let file = root.appendingPathComponent(path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
            task.didFinish()
            return
        }
        let types = ["js": "text/javascript", "wasm": "application/wasm", "json": "application/json", "webmanifest": "application/manifest+json", "woff2": "font/woff2"]
        let ext = file.pathExtension
        let type = types[ext] ?? UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let progress = Progress()
    let explain = Explain()

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(Files(), forURLScheme: scheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        #if CHECK
        prepareCheck(config)
        // a check keeps its made-up tries to itself, unless it is the one about GitHub, on a branch of its own
        if ProcessInfo.processInfo.environment["CHECK_BRANCH"] != nil { config.userContentController.addScriptMessageHandler(progress, contentWorld: .page, name: "progress") }
        #else
        config.userContentController.addScriptMessageHandler(progress, contentWorld: .page, name: "progress")
        #endif
        config.userContentController.addScriptMessageHandler(explain, contentWorld: .page, name: "explain")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isInspectable = true
        web.underPageBackgroundColor = NSColor(red: 0x30 / 255, green: 0x2E / 255, blue: 0x2B / 255, alpha: 1)

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 900), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Open Chess"
        // the page lives on until the last progress is sent
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 420, height: 600)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("main")
        #if CHECK
        runCheck()
        #else
        window.makeKeyAndOrderFront(nil)
        #endif
        web.load(URLRequest(url: URL(string: "\(scheme)://app/index.html#/train")!))
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    // what was played in the last seconds goes to GitHub first; without a connection the next launch sends it
    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        var left = false
        let leave = {
            if !left { app.reply(toApplicationShouldTerminate: true) }
            left = true
        }
        web.callAsyncJavaScript("await window.flushProgress?.()", in: nil, in: .page) { _ in leave() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: leave)
        return .terminateLater
    }

    // links to other sites open in the browser
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        guard let url = action.request.url, let s = url.scheme, s == "http" || s == "https" else { return decisionHandler(.allow) }
        NSWorkspace.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "http" || url.scheme == "https" { NSWorkspace.shared.open(url) }
        return nil
    }

    // importing a PGN or a backup, and saving one
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.begin { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.begin { completionHandler($0 == .OK ? panel.url : nil) }
    }
}

func menu() -> NSMenu {
    let bar = NSMenu()
    func add(_ title: String, _ items: [(String, Selector?, String)]) {
        let sub = NSMenu(title: title)
        for (name, action, key) in items {
            sub.addItem(name == "-" ? .separator() : NSMenuItem(title: name, action: action, keyEquivalent: key))
        }
        let item = NSMenuItem()
        item.submenu = sub
        bar.addItem(item)
    }
    add("Open Chess", [("Hide Open Chess", #selector(NSApplication.hide(_:)), "h"), ("-", nil, ""), ("Quit Open Chess", #selector(NSApplication.terminate(_:)), "q")])
    add("Edit", [("Undo", Selector(("undo:")), "z"), ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
    add("Window", [("Close", #selector(NSWindow.performClose(_:)), "w"), ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")])
    return bar
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
#if CHECK
app.setActivationPolicy(.accessory)
#else
app.setActivationPolicy(.regular)
app.mainMenu = menu()
app.activate()
#endif
app.run()
