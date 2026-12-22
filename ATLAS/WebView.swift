import SwiftUI
import UIKit
import WebKit

/// Shows ATLAS from your PC, and connects it to the iPhone's speech recognition, Siri, haptics and notifications.
struct AtlasWebView: UIViewRepresentable {
    let host: String
    let reloadToken: Int
    let talkRequests: Int
    @Binding var failed: Bool

    func makeCoordinator() -> WebCoordinator {
        WebCoordinator(failed: $failed)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .default()
        let controller = WKUserContentController()
        controller.add(WeakScriptHandler(context.coordinator), name: "atlas")
        controller.addUserScript(WKUserScript(source: LocalWeb.bootScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = controller
        config.setURLSchemeHandler(LocalWeb.shared, forURLScheme: LocalWeb.scheme)

        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = Theme.backgroundUI
        web.scrollView.backgroundColor = Theme.backgroundUI
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsBackForwardNavigationGestures = false
        if #available(iOS 16.4, *) {
            web.isInspectable = true
        }

        let c = context.coordinator
        c.web = web
        c.host = host
        c.reloadToken = reloadToken
        c.talkRequests = 0
        c.load()
        if talkRequests > 0 {
            c.talkRequests = talkRequests
            c.bridge.emit("talk", [:])
        }
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        let c = context.coordinator
        if c.host != host {
            c.host = host
            c.load()
        }
        if c.reloadToken != reloadToken {
            c.reloadToken = reloadToken
            c.load()
        }
        if c.talkRequests != talkRequests {
            c.talkRequests = talkRequests
            c.bridge.emit("talk", [:])
        }
    }
}

/// Stops the web view and its coordinator keeping each other alive.
final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

@MainActor
final class WebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    var failed: Binding<Bool>
    weak var web: WKWebView?
    var host = ""
    var reloadToken = 0
    var talkRequests = 0
    private var triedPlain = false
    private var local = false          // showing the app's own copy of the page (atlas://app)
    private var loadedAt = Date()
    lazy var bridge = Bridge(coordinator: self)
    private var answerObserver: NSObjectProtocol?
    private var activeObserver: NSObjectProtocol?

    init(failed: Binding<Bool>) {
        self.failed = failed
        super.init()
        activeObserver = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self = self, self.local, LocalWeb.available else { return }
                self.justActive = true
                self.refreshCopy()   // a newer ATLAS on the PC: the app picks it up when you come back to it
            }
        }
        answerObserver = NotificationCenter.default.addObserver(forName: .atlasAnswer, object: nil, queue: .main) { [weak self] note in
            guard let id = note.object as? String else { return }
            Task { @MainActor [weak self] in
                guard let self = self else { return }
                if self.bridge.ready { _ = Ringer.takeAnswer() }   // (not ready: the page asks for it when it says hello)
                self.bridge.emit("answer", ["id": id])
            }
        }
    }

    /// The app's own copy when it has one (it works with the PC off); the first time, the page from the PC, which
    /// hands this iPhone's settings over before the switch.
    func load() {
        triedPlain = false
        if LocalWeb.available && UserDefaults.standard.bool(forKey: "handedOver") {
            openLocal()
            refreshCopy()
        } else {
            open(secure: true)
        }
    }

    func openLocal() {
        let pc = host.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? host
        guard let web = web, let url = URL(string: "atlas://app/index.html?app=1&pc=\(pc)") else { return }
        local = true
        loadedAt = Date()
        bridge.ready = false
        failed.wrappedValue = false
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(WKUserScript(source: LocalWeb.bootScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.load(URLRequest(url: url))
    }

    /// Bring the copy up to date from the PC; if it changed, show the new one (4.6: whenever it changes while you're
    /// just opening the app, not only in the first 20 seconds).
    func refreshCopy() {
        let pc = host
        Task { @MainActor in
            let changed = await LocalWeb.sync(host: pc)
            if changed && self.local && (Date().timeIntervalSince(self.loadedAt) < 120 || self.justActive) {
                self.justActive = false
                self.openLocal()
            }
        }
    }
    var justActive = false

    /// The page from the PC has handed its settings over: switch to the app's own copy.
    func switchToLocal() {
        let pc = host
        Task { @MainActor in
            _ = await LocalWeb.sync(host: pc)
            if LocalWeb.available {
                self.openLocal()
            }
        }
    }

    private func open(secure: Bool) {
        let address = secure ? "https://\(host):8766/" : "http://\(host):8765/"
        guard let web = web, let url = URL(string: address) else { return }
        local = false
        bridge.ready = false
        failed.wrappedValue = false
        web.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 6))
    }

    func run(_ script: String) {
        web?.evaluateJavaScript(script, completionHandler: nil)
    }

    // MARK: navigation

    /// ATLAS makes its own security certificate, so the app trusts it for your PC on your home network.
    func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge,
                 completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
           let trust = challenge.protectionSpace.serverTrust,
           PCLink.isTrustedHost(challenge.protectionSpace.host) {
            completionHandler(.useCredential, URLCredential(trust: trust))
        } else {
            completionHandler(.performDefaultHandling, nil)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        if local {
            // the app's own copy didn't open: the page from the PC, as before
            open(secure: true)
            return
        }
        if !triedPlain {
            // older ATLAS without the secure connection: use the plain one
            triedPlain = true
            open(secure: false)
            return
        }
        if LocalWeb.available {
            // the PC is off or away: the app's own copy works without it (it answers through Claude on the phone)
            openLocal()
            return
        }
        failed.wrappedValue = true
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        if !local && LocalWeb.available {
            openLocal()
            return
        }
        failed.wrappedValue = true
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()
        if ["about", "blob", "data", LocalWeb.scheme].contains(scheme) {
            decisionHandler(.allow)
            return
        }
        if scheme == "http" || scheme == "https" {
            let isSubFrame = navigationAction.targetFrame.map { !$0.isMainFrame } ?? false
            if url.host == host || isSubFrame {
                decisionHandler(.allow)
            } else {
                UIApplication.shared.open(url)  // other websites open in Safari or their own app
                decisionHandler(.cancel)
            }
            return
        }
        UIApplication.shared.open(url)  // phone calls, messages, maps, Shortcuts, Spotify…
        decisionHandler(.cancel)
    }

    // links that open a new window
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            UIApplication.shared.open(url)
        }
        return nil
    }

    // the camera ("what's this?") and microphone, for ATLAS only
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == host || origin.protocol == LocalWeb.scheme ? .grant : .deny)
    }

    // MARK: messages from the page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
        let id = (body["id"] as? NSNumber)?.intValue
        bridge.handle(cmd: cmd, id: id, data: body)
    }
}

/// The commands the ATLAS page can ask the iPhone to do.
@MainActor
final class Bridge {
    unowned let coordinator: WebCoordinator
    let listener = Listener()
    var ready = false
    private var pendingTalk = false

    init(coordinator: WebCoordinator) {
        self.coordinator = coordinator
    }

    func handle(cmd: String, id: Int?, data: [String: Any]) {
        switch cmd {
        case "hello":
            ready = true
            saveLink(data)
            let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
            reply(id, ["app": "ios", "version": version, "speech": true, "wake": true, "notify": true, "local": LocalWeb.available, "ring": true, "localAI": LocalAI.available, "geo": true, "live": LiveTimers.available, "leave": true])
            if pendingTalk {
                pendingTalk = false
                emit("talk", [:])
            }
            if let call = Ringer.takeAnswer() {   // opened by answering ATLAS's call
                emit("answer", ["id": call])
            }
        case "saveLink":
            saveLink(data)
        case "handover":
            LocalWeb.saveHandover(data["items"] as? [String: Any] ?? [:])
            reply(id, ["ok": true])
            coordinator.switchToLocal()
        case "haptic":
            let style = data["style"] as? String ?? "light"
            let generator = UIImpactFeedbackGenerator(style: style == "heavy" ? .heavy : style == "medium" ? .medium : .light)
            generator.impactOccurred()
        case "speak":
            // ATLAS's voice when the PC is off: the iPhone's own best British voice
            let text = data["text"] as? String ?? ""
            let rate = (data["rate"] as? NSNumber)?.doubleValue ?? 1.0
            NativeVoice.shared.speak(text, rate: rate) { [weak self] in
                Task { @MainActor in
                    self?.reply(id, ["done": true])
                }
            }
        case "stopSpeaking":
            NativeVoice.shared.stop()
        case "listen":
            startListening(id: id, data: data)
        case "finishListening":
            listener.finish()
        case "stopListening":
            listener.cancel()
        case "wake":
            let given = data["targets"] as? [[String: Any]] ?? []
            let sent = WakeOnLan.send(targets: given.isEmpty ? WakeOnLan.savedTargets() : given)
            reply(id, ["ok": sent > 0, "sent": sent])
        case "notify":
            Notifier.shared.show(title: data["title"] as? String ?? "ATLAS", body: data["body"] as? String ?? "")
        case "geo":
            // reminders for a place (works with the app closed)
            let items = data["items"] as? [[String: Any]] ?? []
            Task { @MainActor [weak self] in
                let placed = await Geo.shared.replace(items)
                self?.reply(id, ["placed": placed])
            }
        case "liveTimers":
            // timers on the Lock Screen and in the Dynamic Island
            let items = data["items"] as? [[String: Any]] ?? []
            Task { await LiveTimers.sync(items) }
        case "leaving":
            // tell the PC when you leave home (on or off)
            let on = data["on"] as? Bool ?? true
            Task { @MainActor [weak self] in
                Geo.shared.setLeaving(on)
                self?.reply(id, ["ok": Geo.shared.home != nil])
            }
        case "setHome":
            Task { @MainActor [weak self] in
                let ok = await Geo.shared.setHome()
                self?.reply(id, ["ok": ok])
            }
        case "localAI":
            // the iPhone's own AI (iOS 26): answers with no PC and no internet
            let system = data["system"] as? String ?? ""
            let prompt = data["prompt"] as? String ?? ""
            Task { @MainActor [weak self] in
                let text = await LocalAI.respond(system: system, prompt: prompt)
                self?.reply(id, ["text": text ?? "", "ok": text != nil])
            }
        case "ring":
            // calls from ATLAS that this iPhone rings by itself (works with the PC off)
            Ringer.replace(data["items"] as? [[String: Any]] ?? [])
            reply(id, ["ok": true])
        case "schedule":
            Notifier.shared.replaceSchedule(data["items"] as? [[String: Any]] ?? [])
        case "widget":
            WidgetShare.save(data)
        case "openURL":
            if let text = data["url"] as? String, let url = URL(string: text) {
                UIApplication.shared.open(url)
            }
        default:
            reply(id, ["error": "unknown"])
        }
    }

    private func saveLink(_ data: [String: Any]) {
        let defaults = UserDefaults.standard
        if let token = data["token"] as? String, !token.isEmpty {
            defaults.set(token, forKey: "token")
        }
        if let hosts = data["hosts"] as? [String], !hosts.isEmpty {
            defaults.set(Array(hosts.prefix(5)), forKey: "hosts")   // home Wi-Fi and Tailscale: Siri uses whichever answers
        }
        if let wol = data["wol"] as? [[String: Any]], !wol.isEmpty,
           let json = try? JSONSerialization.data(withJSONObject: wol) {
            defaults.set(json, forKey: "wol")
        }
    }

    private func startListening(id: Int?, data: [String: Any]) {
        let lang = data["lang"] as? String ?? "en-GB"
        let timeout = ((data["timeout"] as? NSNumber)?.doubleValue ?? 9000) / 1000
        emit("listening", ["on": true])
        listener.start(locale: lang, timeout: timeout, onPartial: { [weak self] text in
            Task { @MainActor in
                self?.emit("partial", ["text": text])
            }
        }, onDone: { [weak self] text, error in
            Task { @MainActor in
                if let error = error {
                    self?.reply(id, ["error": error])
                } else {
                    self?.reply(id, ["text": text])
                }
                self?.emit("listening", ["on": false])
            }
        })
    }

    func reply(_ id: Int?, _ value: [String: Any]) {
        guard let id = id else { return }
        coordinator.run("window.atlasNative && window.atlasNative.reply(\(id), \(Bridge.json(value)))")
    }

    func emit(_ name: String, _ value: [String: Any]) {
        guard ready else {
            if name == "talk" { pendingTalk = true }
            return
        }
        coordinator.run("window.atlasNative && window.atlasNative.emit(\(Bridge.json(name)), \(Bridge.json(value)))")
    }

    static func json(_ value: Any) -> String {
        let wrapped: Any = (value is String) ? [value] : value
        guard JSONSerialization.isValidJSONObject(wrapped),
              let data = try? JSONSerialization.data(withJSONObject: wrapped),
              let text = String(data: data, encoding: .utf8) else { return "null" }
        if value is String {
            return String(text.dropFirst().dropLast())  // "[\"x\"]" -> "\"x\""
        }
        return text
    }
}
