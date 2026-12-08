// W4 Passwords in website tabs on iPhone: injects W4's page script
// (public/autofill.js, from src/autofill-page.ts) into every frame of every
// page, in W4's own content world (like Electron's isolated world: the page
// can't see it, its message handler or what W4 sends), and relays between it
// and the W4 UI. Each frame's origin comes from WebKit (the message's frame),
// never from the message; W4 answers only the frame that spoke.
import WebKit

final class WebAutofill: NSObject, WKScriptMessageHandler {
    static let world = WKContentWorld.world(name: "w4.autofill")
    private static let script: String? = {
        guard let url = Bundle.main.url(forResource: "autofill", withExtension: "js", subdirectory: "public") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }()

    private let emit: ([String: Any]) -> Void
    /** Each page's frames that spoke (frame id → the frame). */
    private var frames: [Int: [String: WKFrameInfo]] = [:]

    init(emit: @escaping ([String: Any]) -> Void) {
        self.emit = emit
    }

    /** On a new page's configuration: the script in every frame, and its message handler, both in W4's world. */
    func install(on config: WKWebViewConfiguration) {
        guard let source = WebAutofill.script else { return }
        let content = config.userContentController
        content.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentEnd, forMainFrameOnly: false, in: WebAutofill.world))
        content.add(self, contentWorld: WebAutofill.world, name: "w4autofill")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let view = message.webView, let body = message.body as? [String: Any],
              let frame = body["frame"] as? String, let kind = body["kind"] as? String else { return }
        let o = message.frameInfo.securityOrigin
        let origin = o.port == 0 ? "\(o.protocol)://\(o.host)" : "\(o.protocol)://\(o.host):\(o.port)"
        frames[view.tag, default: [:]][frame] = message.frameInfo
        emit(["id": view.tag, "frame": frame, "origin": origin, "main": message.frameInfo.isMainFrame, "kind": kind, "payload": body["payload"] ?? NSNull()])
    }

    /** W4 → one frame of `view`: {kind, payload} as the page script reads it. False if that frame never spoke. */
    func send(to view: WKWebView, frame: String, kind: String, payload: Any) -> Bool {
        guard let info = frames[view.tag]?[frame],
              let data = try? JSONSerialization.data(withJSONObject: ["kind": kind, "payload": payload], options: [.fragmentsAllowed]),
              let json = String(data: data, encoding: .utf8) else { return false }
        let js = "(() => { const m = \(json); window.__w4autofill && window.__w4autofill(m.kind, m.payload); })()"
        view.evaluateJavaScript(js, in: info, in: WebAutofill.world) { _ in }
        return true
    }

    func forget(_ id: Int) {
        frames[id] = nil
    }
}
