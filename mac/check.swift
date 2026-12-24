// Built only by mac/check.sh: the same app and web view with nothing on screen, no sound and a throwaway
// profile, driven by a script that plays it. The script's report is printed and its pictures are saved.
#if CHECK
import AppKit
import WebKit

final class Reports: NSObject, WKScriptMessageHandlerWithReply {
    weak var app: App?
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let body = m.body as! [String: Any]
        if let line = body["log"] as? String {
            print(line)
            replyHandler(true, nil)
        } else if let name = body["shot"] as? String {
            app!.web.takeSnapshot(with: nil) { image, _ in
                let png = image.flatMap { $0.tiffRepresentation }.flatMap { NSBitmapImageRep(data: $0) }?.representation(using: .png, properties: [:])
                try? png?.write(to: URL(fileURLWithPath: CommandLine.arguments[2]).appendingPathComponent(name + ".png"))
                replyHandler(png != nil, nil)
            }
        } else if let code = body["exit"] as? Int {
            fflush(stdout)
            exit(Int32(code))
        }
    }
}

let reports = Reports()

extension App {
    func prepareCheck(_ config: WKWebViewConfiguration) {
        setvbuf(stdout, nil, _IOLBF, 0)
        reports.app = self
        config.websiteDataStore = .nonPersistent()
        config.preferences.setValue(false, forKey: "hiddenPageDOMTimerThrottlingEnabled")
        config.userContentController.addScriptMessageHandler(reports, contentWorld: .page, name: "check")
        let mute = "window.AudioContext = undefined; window.Audio = function () { return { play: async () => {}, pause() {} } };"
        config.userContentController.addUserScript(WKUserScript(source: mute, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let script = try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
        config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    func runCheck() {
        window.setContentSize(NSSize(width: 1360, height: 900))
        // off every screen: laid out and drawn, never seen
        window.setFrameOrigin(NSPoint(x: -20000, y: -20000))
        window.orderBack(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 100) { print("timed out"); exit(3) }
    }
}
#endif
