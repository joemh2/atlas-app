import Foundation
import Network

/// Wake-on-LAN: the "magic packet" that turns a PC on over the network.
/// The PC must be connected by cable, with Wake-on-LAN switched on (ATLAS on the PC checks this for you).
enum WakeOnLan {
    /// The PC's network details, saved while ATLAS was connected.
    static func savedTargets() -> [[String: Any]] {
        guard let data = UserDefaults.standard.data(forKey: "wol"),
              let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return list
    }

    @discardableResult
    static func wakeSaved() -> Bool {
        send(targets: savedTargets()) > 0
    }

    static func packet(mac: String) -> Data? {
        let hex = mac.replacingOccurrences(of: ":", with: "").replacingOccurrences(of: "-", with: "")
        guard hex.count == 12 else { return nil }
        var bytes: [UInt8] = []
        var index = hex.startIndex
        while index < hex.endIndex {
            let next = hex.index(index, offsetBy: 2)
            guard let byte = UInt8(hex[index..<next], radix: 16) else { return nil }
            bytes.append(byte)
            index = next
        }
        var packet = [UInt8](repeating: 0xFF, count: 6)
        for _ in 0..<16 {
            packet += bytes
        }
        return Data(packet)
    }

    /// Sends the packet to every address we know, a few times. Returns how many sends were started.
    static func send(targets: [[String: Any]]) -> Int {
        var count = 0
        for target in targets {
            guard let mac = target["mac"] as? String, let data = packet(mac: mac) else { continue }
            var hosts: [String] = []
            if let ip = target["ip"] as? String, !ip.isEmpty { hosts.append(ip) }
            if let broadcast = target["broadcast"] as? String, !broadcast.isEmpty { hosts.append(broadcast) }
            hosts.append("255.255.255.255")
            for host in hosts {
                for port: UInt16 in [9, 7] {
                    for attempt in 0..<3 {
                        sendUDP(data, host: host, port: port, after: Double(attempt) * 0.4)
                        count += 1
                    }
                }
            }
        }
        return count
    }

    private static func sendUDP(_ data: Data, host: String, port: UInt16, after delay: Double) {
        guard let nwPort = NWEndpoint.Port(rawValue: port) else { return }
        let queue = DispatchQueue.global(qos: .userInitiated)
        queue.asyncAfter(deadline: .now() + delay) {
            let connection = NWConnection(host: NWEndpoint.Host(host), port: nwPort, using: .udp)
            connection.stateUpdateHandler = { state in
                switch state {
                case .ready:
                    connection.send(content: data, completion: .contentProcessed { _ in
                        connection.cancel()
                    })
                case .failed, .waiting:
                    connection.cancel()
                default:
                    break
                }
            }
            connection.start(queue: queue)
            queue.asyncAfter(deadline: .now() + 3) {
                connection.cancel()
            }
        }
    }
}
