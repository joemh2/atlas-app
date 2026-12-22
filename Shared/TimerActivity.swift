import Foundation
#if canImport(ActivityKit) && !NO_LIVE
import ActivityKit

/// A timer on the Lock Screen and in the Dynamic Island. The app starts it; the widget draws it.
@available(iOS 16.2, *)
struct TimerActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var start: Date
        var end: Date
    }

    var timerId: String
    var label: String
}
#endif
