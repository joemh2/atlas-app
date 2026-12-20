import Foundation

/// The app group that the ATLAS app and its Home Screen widget share.
/// AltStore gives app groups a new name when it installs an app (it adds your Apple ID's team code), so the real name
/// is looked up: first in what AltStore writes into the app, then in the app's provisioning profile.
enum SharedGroup {
    static let base = "group.com.atlas.assistant"

    static let name: String = {
        var names: [String] = []
        if let alt = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] {
            names += alt
        }
        names += provisionedGroups()
        return names.first(where: { $0.hasPrefix(base) }) ?? base
    }()

    static var defaults: UserDefaults? { UserDefaults(suiteName: name) }

    private static func provisionedGroups() -> [String] {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), options: [], in: start.lowerBound..<data.endIndex) else {
            return []
        }
        let xml = data.subdata(in: start.lowerBound..<end.upperBound)
        guard let plist = try? PropertyListSerialization.propertyList(from: xml, options: [], format: nil) as? [String: Any],
              let entitlements = plist["Entitlements"] as? [String: Any],
              let groups = entitlements["com.apple.security.application-groups"] as? [String] else {
            return []
        }
        return groups
    }
}
