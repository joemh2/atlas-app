import Foundation
import WidgetKit

/// What the Home Screen widget shows. ATLAS's page sends it (next reminder, weather, whether the PC is on) and the app
/// keeps it where the widget can read it.
enum WidgetShare {
    static func save(_ data: [String: Any]) {
        var clean: [String: Any] = [:]
        for key in ["next", "temp", "sky", "name"] {
            if let text = data[key] as? String { clean[key] = text }
        }
        if let at = data["nextAt"] as? Double { clean["nextAt"] = at }
        if let at = data["nextAt"] as? Int { clean["nextAt"] = Double(at) }
        if let pc = data["pc"] as? Bool { clean["pc"] = pc }
        guard let defaults = SharedGroup.defaults,
              let json = try? JSONSerialization.data(withJSONObject: clean) else { return }
        defaults.set(json, forKey: "widget")
        defaults.set(Date().timeIntervalSince1970, forKey: "widgetSaved")
        WidgetCenter.shared.reloadAllTimelines()
    }
}
