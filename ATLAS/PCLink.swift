import Foundation

enum AtlasError: Error {
    case notPaired
    case noPC
}

/// Talks to ATLAS on your PC: used by Siri, the setup screen and finding the PC on your Wi-Fi.
final class PCLink: NSObject, URLSessionDelegate, @unchecked Sendable {
    static let shared = PCLink()

    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.waitsForConnectivity = false
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    static var host: String { UserDefaults.standard.string(forKey: "host") ?? "" }
    static var token: String { UserDefaults.standard.string(forKey: "token") ?? "" }

    static func cleanHost(_ raw: String) -> String {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        for prefix in ["https://", "http://"] where text.hasPrefix(prefix) {
            text = String(text.dropFirst(prefix.count))
        }
        if let slash = text.firstIndex(of: "/") {
            text = String(text[..<slash])
        }
        if let colon = text.lastIndex(of: ":"), !text.contains("]") {
            text = String(text[..<colon])
        }
        return text
    }

    /// ATLAS makes its own certificate, so we accept it for your PC and for home-network addresses only.
    static func isTrustedHost(_ name: String) -> Bool {
        if !host.isEmpty && name == host { return true }
        if name.hasSuffix(".local") || name.hasSuffix(".ts.net") { return true }
        let parts = name.split(separator: ".").compactMap { Int($0) }
        guard parts.count == 4 else { return false }
        if parts[0] == 10 || parts[0] == 127 { return true }
        if parts[0] == 192 && parts[1] == 168 { return true }
        if parts[0] == 172 && (16...31).contains(parts[1]) { return true }
        if parts[0] == 100 && (64...127).contains(parts[1]) { return true }  // Tailscale
        return false
    }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
           let trust = challenge.protectionSpace.serverTrust,
           PCLink.isTrustedHost(challenge.protectionSpace.host) {
            completionHandler(.useCredential, URLCredential(trust: trust))
        } else {
            completionHandler(.performDefaultHandling, nil)
        }
    }

    /// A file from the PC over its secure connection (the app keeps its own copy of ATLAS's page).
    func download(_ url: URL, timeout: TimeInterval = 20) async throws -> Data {
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw URLError(.badServerResponse)
        }
        return data
    }

    private var found: (host: String, at: Date)?

    /// Your PC has two addresses, one on the home Wi-Fi and one on Tailscale that works anywhere: the one that answers first.
    private func workingHost() async -> String {
        let main = PCLink.host
        if let last = found, Date().timeIntervalSince(last.at) < 60 { return last.host }
        var all = [main]
        for other in UserDefaults.standard.stringArray(forKey: "hosts") ?? [] where !all.contains(other) {
            all.append(other)
        }
        guard all.count > 1 else { return main }
        let candidates = all
        let first = await withTaskGroup(of: String?.self) { group -> String? in
            for candidate in candidates {
                group.addTask { await self.quickPing(candidate) ? candidate : nil }
            }
            for await answer in group {
                if let answer = answer {
                    group.cancelAll()
                    return answer
                }
            }
            return nil
        }
        if let first = first { found = (first, Date()) }
        return first ?? main
    }

    /// Calls ATLAS on the PC, over the secure connection first, then the plain one.
    func request(_ path: String, body: [String: Any]? = nil, timeout: TimeInterval = 30) async throws -> Data {
        guard !PCLink.host.isEmpty else { throw AtlasError.noPC }
        let host = await workingHost()
        var lastError: Error = URLError(.cannotConnectToHost)
        for base in ["https://\(host):8766", "http://\(host):8765"] {
            guard let url = URL(string: base + path) else { continue }
            var request = URLRequest(url: url, timeoutInterval: timeout)
            request.setValue(PCLink.token, forHTTPHeaderField: "X-Atlas-Token")
            if let body = body {
                request.httpMethod = "POST"
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = try? JSONSerialization.data(withJSONObject: body)
            }
            do {
                let (data, response) = try await session.data(for: request)
                if let http = response as? HTTPURLResponse, http.statusCode == 401 || http.statusCode == 403 {
                    throw AtlasError.notPaired
                }
                return data
            } catch AtlasError.notPaired {
                throw AtlasError.notPaired
            } catch {
                lastError = error
            }
        }
        throw lastError
    }

    /// Ask ATLAS anything; returns what it says.
    func ask(_ text: String) async -> String {
        do {
            let data = try await request("/api/ask", body: ["text": text, "device": "siri"], timeout: 90)
            if let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                if let reply = object["text"] as? String, !reply.isEmpty { return reply }
                if let error = object["error"] as? String { return "ATLAS had a problem: \(error)." }
            }
            return "ATLAS didn't answer."
        } catch AtlasError.notPaired {
            return "Open the ATLAS app once so it can pair with your PC."
        } catch AtlasError.noPC {
            return "Open the ATLAS app first to connect it to your PC."
        } catch {
            return "I can't reach your PC. Is it on, with ATLAS running? You can say: wake my PC with ATLAS."
        }
    }

    func ping(_ host: String, timeout: TimeInterval = 4) async -> Bool {
        for base in ["https://\(host):8766", "http://\(host):8765"] {
            guard let url = URL(string: base + "/api/ping") else { continue }
            let request = URLRequest(url: url, timeoutInterval: timeout)
            if let (data, _) = try? await session.data(for: request),
               let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               object["name"] as? String == "ATLAS" {
                return true
            }
        }
        return false
    }

    /// Looks for ATLAS on every address of this Wi-Fi network.
    func discover() async -> String? {
        guard let mine = PCLink.wifiAddress() else { return nil }
        let parts = mine.split(separator: ".")
        guard parts.count == 4 else { return nil }
        let prefix = parts[0...2].joined(separator: ".")
        // the last PC we used first, it's usually still the same
        let last = UserDefaults.standard.string(forKey: "lastHost") ?? ""
        if !last.isEmpty, await quickPing(last) { return last }
        return await withTaskGroup(of: String?.self) { group in
            for index in 1...254 {
                let candidate = "\(prefix).\(index)"
                if candidate == mine { continue }
                group.addTask {
                    await self.quickPing(candidate) ? candidate : nil
                }
            }
            for await found in group {
                if let found = found {
                    group.cancelAll()
                    return found
                }
            }
            return nil
        }
    }

    private func quickPing(_ host: String) async -> Bool {
        guard let url = URL(string: "http://\(host):8765/api/ping") else { return false }
        let request = URLRequest(url: url, timeoutInterval: 3)
        guard let (data, _) = try? await session.data(for: request),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
        return object["name"] as? String == "ATLAS"
    }

    /// This iPhone's address on Wi-Fi.
    static func wifiAddress() -> String? {
        var result: String?
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0, let first = list else { return nil }
        defer { freeifaddrs(list) }
        for pointer in sequence(first: first, next: { $0.pointee.ifa_next }) {
            let entry = pointer.pointee
            guard let address = entry.ifa_addr, address.pointee.sa_family == UInt8(AF_INET) else { continue }
            let name = String(cString: entry.ifa_name)
            guard name == "en0" else { continue }
            var buffer = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(address, socklen_t(address.pointee.sa_len), &buffer, socklen_t(buffer.count), nil, 0, NI_NUMERICHOST) == 0 {
                result = String(cString: buffer)
            }
        }
        return result
    }
}
