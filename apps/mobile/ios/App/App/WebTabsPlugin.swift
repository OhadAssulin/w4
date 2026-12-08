// Old Web tabs on iPhone: real WKWebViews drawn where the W4 UI reports
// (like Electron's WebContentsView on desktop). Cookies and storage persist, so
// logins survive restarts; each profile has its own store (iOS 17+).
// Room layouts' website areas are pages here too (ids from areaBase up): placed
// one by one, and locked for people who follow the editors (no link clicks,
// form posts or new windows; what was refused is reported as "blocked").
import Capacitor
import WebKit

@objc(WebTabsPlugin)
public class WebTabsPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate, WKUIDelegate {
    public let identifier = "WebTabsPlugin"
    public let jsName = "WebTabs"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "command", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "place", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLocked", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "autofill", returnType: CAPPluginReturnPromise),
    ]

    /** Room layouts' website areas; below it, Old Web's tabs. */
    private static let areaBase = 1_000_000
    private var locked: Set<Int> = []

    private var tabs: [Int: WKWebView] = [:]
    /** W4 Passwords in the pages (WebAutofill.swift). */
    private lazy var autofill = WebAutofill { [weak self] data in self?.notifyListeners("autofill", data: data) }
    private var observers: [Int: [NSKeyValueObservation]] = [:]

    private func host() -> UIView? { bridge?.viewController?.view }

    /// Each profile keeps its own website logins (like the desktop's per-profile sessions).
    /// Personal uses the default store, so logins from before profiles stay where they were.
    private func dataStore(for profile: String?) -> WKWebsiteDataStore {
        guard let profile = profile, !profile.isEmpty, profile != "personal" else { return .default() }
        if #available(iOS 17.0, *) {
            let key = "w4.websiteStore.\(profile)"
            let id: UUID
            if let saved = UserDefaults.standard.string(forKey: key).flatMap(UUID.init(uuidString:)) {
                id = saved
            } else {
                id = UUID()
                UserDefaults.standard.set(id.uuidString, forKey: key)
            }
            return WKWebsiteDataStore(forIdentifier: id)
        }
        return .default()
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let id = call.getInt("id"), let raw = call.getString("url"), let url = URL(string: raw) else { return call.reject("id and url are required") }
        let lock = call.getBool("locked") == true
        DispatchQueue.main.async {
            if lock { self.locked.insert(id) } else { self.locked.remove(id) }
            if self.tabs[id] == nil {
                let config = WKWebViewConfiguration()
                config.websiteDataStore = self.dataStore(for: call.getString("profile"))
                config.allowsInlineMediaPlayback = true
                self.autofill.install(on: config)
                let view = WKWebView(frame: .zero, configuration: config)
                view.navigationDelegate = self
                view.uiDelegate = self
                view.allowsBackForwardNavigationGestures = true
                view.isHidden = true
                view.tag = id
                self.host()?.addSubview(view)
                self.tabs[id] = view
                self.observe(id, view)
            }
            self.tabs[id]?.load(URLRequest(url: url))
            call.resolve()
        }
    }

    private func observe(_ id: Int, _ view: WKWebView) {
        let send = { [weak self, weak view] in
            guard let self, let view else { return }
            self.notifyListeners("update", data: [
                "id": id,
                "url": view.url?.absoluteString ?? "",
                "title": view.title ?? "",
                "loading": view.isLoading,
                "canGoBack": view.canGoBack,
                "canGoForward": view.canGoForward,
            ])
        }
        observers[id] = [
            view.observe(\.title) { _, _ in send() },
            view.observe(\.url) { _, _ in send() },
            view.observe(\.isLoading) { _, _ in send() },
            view.observe(\.canGoBack) { _, _ in send() },
            view.observe(\.canGoForward) { _, _ in send() },
        ]
    }

    @objc func close(_ call: CAPPluginCall) {
        guard let id = call.getInt("id") else { return call.reject("id is required") }
        DispatchQueue.main.async {
            self.observers[id] = nil
            self.tabs[id]?.removeFromSuperview()
            self.tabs[id] = nil
            self.locked.remove(id)
            self.autofill.forget(id)
            call.resolve()
        }
    }

    /// W4 → the frame of a page that spoke (W4 Passwords): "fill", or "popup" (the fill bar opened or closed).
    @objc func autofill(_ call: CAPPluginCall) {
        guard let id = call.getInt("id"), let frame = call.getString("frame"), let kind = call.getString("kind") else { return call.reject("id, frame and kind are required") }
        let payload: Any = call.options["payload"] ?? NSNull()
        DispatchQueue.main.async {
            guard let view = self.tabs[id] else { return call.resolve(["sent": false]) }
            call.resolve(["sent": self.autofill.send(to: view, frame: frame, kind: kind, payload: payload)])
        }
    }

    /// Shows one tab in the rectangle the UI reports (CSS px == points); hides the rest.
    @objc func show(_ call: CAPPluginCall) {
        guard let id = call.getInt("id") else { return call.reject("id is required") }
        let rect = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("width") ?? 0, height: call.getDouble("height") ?? 0)
        DispatchQueue.main.async {
            let origin = self.bridge?.webView?.frame.origin ?? .zero
            for (tabId, view) in self.tabs where tabId < WebTabsPlugin.areaBase || tabId == id {
                view.isHidden = tabId != id
                if tabId == id {
                    view.frame = rect.offsetBy(dx: origin.x, dy: origin.y)
                    self.host()?.bringSubviewToFront(view)
                }
            }
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // Old Web's tabs; a room layout's website areas are placed on their own.
            self.tabs.filter { $0.key < WebTabsPlugin.areaBase }.values.forEach { $0.isHidden = true }
            call.resolve()
        }
    }

    /// One page, shown in a rectangle (CSS px == points) or hidden, without touching the others.
    @objc func place(_ call: CAPPluginCall) {
        guard let id = call.getInt("id") else { return call.reject("id is required") }
        let rect = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("width") ?? 0, height: call.getDouble("height") ?? 0)
        let visible = call.getBool("visible") ?? true
        DispatchQueue.main.async {
            guard let view = self.tabs[id] else { return call.resolve() }
            let origin = self.bridge?.webView?.frame.origin ?? .zero
            view.isHidden = !visible
            if visible {
                view.frame = rect.offsetBy(dx: origin.x, dy: origin.y)
                self.host()?.bringSubviewToFront(view)
            }
            call.resolve()
        }
    }

    @objc func setLocked(_ call: CAPPluginCall) {
        guard let id = call.getInt("id") else { return call.reject("id is required") }
        let lock = call.getBool("locked") == true
        DispatchQueue.main.async {
            if lock { self.locked.insert(id) } else { self.locked.remove(id) }
            call.resolve()
        }
    }

    @objc func load(_ call: CAPPluginCall) {
        guard let id = call.getInt("id"), let raw = call.getString("url"), let url = URL(string: raw) else { return call.reject("id and url are required") }
        DispatchQueue.main.async {
            self.tabs[id]?.load(URLRequest(url: url))
            call.resolve()
        }
    }

    @objc func command(_ call: CAPPluginCall) {
        guard let id = call.getInt("id"), let command = call.getString("command") else { return call.reject("id and command are required") }
        DispatchQueue.main.async {
            guard let view = self.tabs[id] else { return call.resolve() }
            let following = self.locked.contains(id)
            switch command {
            case "back": if view.canGoBack && !following { view.goBack() }
            case "forward": if view.canGoForward && !following { view.goForward() }
            case "reload": view.reload()
            case "stop": view.stopLoading()
            default: break
            }
            call.resolve()
        }
    }

    // Only web pages; links that open a new window become a new W4 tab.
    public func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let scheme = action.request.url?.scheme?.lowercased() ?? ""
        // A followed page moves only when W4 loads it (the editors' page), not from inside.
        let fromPage: [WKNavigationType] = [.linkActivated, .formSubmitted, .formResubmitted, .backForward]
        if locked.contains(webView.tag), action.targetFrame?.isMainFrame != false, fromPage.contains(action.navigationType) {
            if let url = action.request.url?.absoluteString { notifyListeners("blocked", data: ["id": webView.tag, "url": url]) }
            return decisionHandler(.cancel)
        }
        decisionHandler(["http", "https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel)
    }

    public func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url?.absoluteString { notifyListeners(locked.contains(webView.tag) ? "blocked" : "newWindow", data: ["id": webView.tag, "url": url]) }
        return nil
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // The page's icon, handed to the UI as a data: URL (its CSP blocks remote images).
        let js = "(document.querySelector(\"link[rel~='icon']\") || {}).href || (location.origin + '/favicon.ico')"
        webView.evaluateJavaScript(js) { [weak self] value, _ in
            guard let self, let href = value as? String, let url = URL(string: href) else { return }
            URLSession.shared.dataTask(with: url) { data, response, _ in
                guard let data, data.count < 64_000, let type = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Type"), type.hasPrefix("image/") else { return }
                let mime = type.split(separator: ";").first.map(String.init) ?? "image/x-icon"
                self.notifyListeners("update", data: ["id": webView.tag, "favicon": "data:\(mime);base64,\(data.base64EncodedString())"])
            }.resume()
        }
    }
}
