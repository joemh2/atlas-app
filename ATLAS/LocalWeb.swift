import Foundation
import WebKit

/// ATLAS's page, kept on the iPhone and served as atlas://app/… so the app opens (with your design, and able to
/// answer by itself) even when the PC is off. The copy is refreshed from the PC whenever it can be reached; the app
/// also carries one, for the very first start.
@MainActor
final class LocalWeb: NSObject, WKURLSchemeHandler {
    static let shared = LocalWeb()
    static let scheme = "atlas"

    nonisolated static var mirror: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("web", isDirectory: true)
    }

    nonisolated static var bundled: URL? {
        Bundle.main.url(forResource: "web", withExtension: nil)
    }

    /// A file of the page: from the copy made from the PC, else the one that came with the app.
    nonisolated static func file(_ path: String) -> URL? {
        let parts = path.split(separator: "/").filter { !$0.isEmpty && $0 != "." && $0 != ".." }
        let rel = parts.isEmpty ? "index.html" : parts.joined(separator: "/")
        for root in [mirror, bundled].compactMap({ $0 }) {
            let candidate = root.appendingPathComponent(rel)
            if FileManager.default.fileExists(atPath: candidate.path) {
                return candidate
            }
        }
        return nil
    }

    nonisolated static var available: Bool {
        file("index.html") != nil
    }

    nonisolated static func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        case "mp3": return "audio/mpeg"
        case "wav": return "audio/wav"
        default: return "application/octet-stream"
        }
    }

    // MARK: serving the page to the web view

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let fallback = URL(string: "atlas://app/")!
        let url = urlSchemeTask.request.url ?? fallback
        guard let found = LocalWeb.file(url.path), let data = try? Data(contentsOf: found) else {
            let missing = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Length": "0"])!
            urlSchemeTask.didReceive(missing)
            urlSchemeTask.didReceive(Data())
            urlSchemeTask.didFinish()
            return
        }
        let headers = ["Content-Type": LocalWeb.mime(found.pathExtension),
                       "Content-Length": String(data.count),
                       "Cache-Control": "no-cache",
                       "Access-Control-Allow-Origin": "*"]
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
    }

    // MARK: the copy from the PC

    nonisolated static func readManifest() -> [String: String] {
        let url = mirror.appendingPathComponent(".manifest.json")
        guard let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: String] else { return [:] }
        return obj
    }

    /// Copies what changed on the PC's page. Returns true when the copy changed.
    static func sync(host: String) async -> Bool {
        guard !host.isEmpty else { return false }
        let base = "https://\(host):8766"
        guard let listURL = URL(string: base + "/api/webfiles"),
              let listData = try? await PCLink.shared.download(listURL, timeout: 8),
              let obj = try? JSONSerialization.jsonObject(with: listData) as? [String: Any],
              let files = obj["files"] as? [[String: Any]], !files.isEmpty else { return false }
        let old = readManifest()
        var wanted: [String: String] = [:]
        for f in files {
            if let p = f["p"] as? String, let h = f["h"] as? String, !p.contains(".."), !p.hasPrefix("/") {
                wanted[p] = h
            }
        }
        if wanted == old, FileManager.default.fileExists(atPath: mirror.appendingPathComponent("index.html").path) {
            return false
        }
        let fm = FileManager.default
        let staging = mirror.deletingLastPathComponent().appendingPathComponent("web-new", isDirectory: true)
        try? fm.removeItem(at: staging)
        do {
            try fm.createDirectory(at: staging, withIntermediateDirectories: true)
        } catch {
            return false
        }
        for (path, hash) in wanted {
            let dest = staging.appendingPathComponent(path)
            try? fm.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
            let existing = mirror.appendingPathComponent(path)
            if old[path] == hash, fm.fileExists(atPath: existing.path) {
                do {
                    try fm.copyItem(at: existing, to: dest)
                    continue
                } catch {
                    // fetch it again below
                }
            }
            let encoded = path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? path
            guard let fileURL = URL(string: base + "/" + encoded),
                  let data = try? await PCLink.shared.download(fileURL, timeout: 20) else {
                try? fm.removeItem(at: staging)
                return false
            }
            do {
                try data.write(to: dest)
            } catch {
                try? fm.removeItem(at: staging)
                return false
            }
        }
        if let manifest = try? JSONSerialization.data(withJSONObject: wanted) {
            try? manifest.write(to: staging.appendingPathComponent(".manifest.json"))
        }
        try? fm.removeItem(at: mirror)
        do {
            try fm.moveItem(at: staging, to: mirror)
        } catch {
            return false
        }
        return true
    }

    // MARK: settings handed over from the page when it still came from the PC

    /// Runs before the page's own code: puts back this device's settings (and the pairing) in the app's copy.
    static func bootScript() -> String {
        var items: [String: String] = [:]
        if let data = UserDefaults.standard.data(forKey: "handover"),
           let obj = try? JSONSerialization.jsonObject(with: data) as? [String: String] {
            items = obj
        }
        let token = PCLink.token
        if !token.isEmpty && items["atlas.token"] == nil {
            items["atlas.token"] = token
        }
        let json = Bridge.json(items)
        return "(function(){if(location.protocol!=='atlas:')return;try{var d=\(json);for(var k in d){if(localStorage.getItem(k)===null)localStorage.setItem(k,d[k]);}}catch(e){}})();"
    }

    static func saveHandover(_ items: [String: Any]) {
        var clean: [String: String] = [:]
        for (k, v) in items {
            if let s = v as? String, k.hasPrefix("atlas") {
                clean[k] = s
            }
        }
        if let data = try? JSONSerialization.data(withJSONObject: clean) {
            UserDefaults.standard.set(data, forKey: "handover")
        }
        UserDefaults.standard.set(true, forKey: "handedOver")
    }
}
