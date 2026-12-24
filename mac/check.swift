// Built only by mac/check.sh: the same app and web view with nothing to see, no sound and storage of
// its own on disk (emptied by check.sh first, as on a first launch), driven by a script that plays it. The script's report is printed and its pictures are saved.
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
        } else if let p = body["press"] as? [Double] {
            // a real mouse press: the board ignores events made by a script
            let web = app!.web!
            let at = web.convert(NSPoint(x: p[0], y: p[1]), to: nil)
            for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                let e = NSEvent.mouseEvent(with: type, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: web.window!.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseDown ? 1 : 0)!
                type == .leftMouseDown ? web.mouseDown(with: e) : web.mouseUp(with: e)
            }
            replyHandler(true, nil)
        } else if let p = body["hover"] as? [Double] {
            let web = app!.web!
            let e = NSEvent.mouseEvent(with: .mouseMoved, location: web.convert(NSPoint(x: p[0], y: p[1]), to: nil), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: web.window!.windowNumber, context: nil, eventNumber: 0, clickCount: 0, pressure: 0)!
            // the mouse's moves go to whoever watches over the web view, not to the view itself
            for area in web.trackingAreas { (area.owner as? NSObject)?.perform(#selector(NSResponder.mouseMoved(with:)), with: e) }
            replyHandler(true, nil)
        } else if let p = body["right"] as? [Double] {
            let web = app!.web!
            func event(_ type: NSEvent.EventType, _ x: Double, _ y: Double) -> NSEvent {
                NSEvent.mouseEvent(with: type, location: web.convert(NSPoint(x: x, y: y), to: nil), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: web.window!.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!
            }
            web.rightMouseDown(with: event(.rightMouseDown, p[0], p[1]))
            web.rightMouseDragged(with: event(.rightMouseDragged, p[2], p[3]))
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) {
                web.rightMouseUp(with: event(.rightMouseUp, p[2], p[3]))
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { replyHandler(true, nil) }
            }
        } else if let k = body["key"] as? [Any] {
            // through the window, so a key reaches the page only when the app has given it the keyboard
            let window = app!.window!
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                window.sendEvent(NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [.function, .numericPad], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, characters: k[1] as! String, charactersIgnoringModifiers: k[1] as! String, isARepeat: false, keyCode: UInt16(k[0] as! Int))!)
            }
            replyHandler("\(type(of: window.firstResponder ?? window))", nil)
        } else if let size = body["size"] as? [Double] {
            app!.window.setContentSize(NSSize(width: size[0], height: size[1]))
            replyHandler(true, nil)
        } else if let code = body["exit"] as? Int {
            fflush(stdout)
            exit(Int32(code))
        }
    }
}

let reports = Reports()

extension NSEvent {
    /// The web view asks which buttons are held and gets those of the real mouse: someone clicking elsewhere on this
    /// Mac would hold a button down in the check too, and its presses would come out as drags.
    @objc class func noButtons() -> Int { 0 }
}

extension NSWindow {
    /// A page tells its content that the mouse moved only in the window being used: the check's is, as far as it knows.
    @objc func alwaysKey() -> Bool { true }
}

extension App {
    func prepareCheck(_ config: WKWebViewConfiguration) {
        setvbuf(stdout, nil, _IOLBF, 0)
        reports.app = self
        method_exchangeImplementations(class_getClassMethod(NSEvent.self, #selector(getter: NSEvent.pressedMouseButtons))!, class_getClassMethod(NSEvent.self, #selector(NSEvent.noButtons))!)
        method_exchangeImplementations(class_getInstanceMethod(NSWindow.self, #selector(getter: NSWindow.isKeyWindow))!, class_getInstanceMethod(NSWindow.self, #selector(NSWindow.alwaysKey))!)
        config.preferences.setValue(false, forKey: "hiddenPageDOMTimerThrottlingEnabled")
        config.userContentController.addScriptMessageHandler(reports, contentWorld: .page, name: "check")
        let mute = "window.AudioContext = undefined; window.Audio = function () { return { play: async () => {}, pause() {} } };"
        config.userContentController.addUserScript(WKUserScript(source: mute, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let file = URL(fileURLWithPath: CommandLine.arguments[1])
        let script = try! [file.deletingLastPathComponent().appendingPathComponent("check-tools.js"), file].map { try String(contentsOf: $0, encoding: .utf8) }.joined(separator: ";\n")
        let part = "window.__part = '\(ProcessInfo.processInfo.environment["PART"] ?? "")'; window.__step = '\(ProcessInfo.processInfo.environment["STEP"] ?? "")';"
        config.userContentController.addUserScript(WKUserScript(source: part, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    func runCheck() {
        window.setContentSize(NSSize(width: 1360, height: 900))
        // on screen but as good as clear and under everything: a page off every screen gets no frames to draw
        window.alphaValue = 0.01
        window.ignoresMouseEvents = true
        window.setFrameOrigin(.zero)
        web.setValue(false, forKey: "windowOcclusionDetectionEnabled")
        window.orderBack(nil)
        NotificationCenter.default.post(name: NSWindow.didBecomeKeyNotification, object: window)
        DispatchQueue.main.asyncAfter(deadline: .now() + 170) { print("timed out"); exit(3) }
    }
}
#endif
