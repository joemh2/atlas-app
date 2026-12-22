import Foundation
#if canImport(ActivityKit) && !NO_LIVE
import ActivityKit
#endif

/// 4.12: timers count down on the Lock Screen and in the Dynamic Island. The page sends its whole list each time it changes.
enum LiveTimers {
    static var available: Bool {
        #if canImport(ActivityKit) && !NO_LIVE
        if #available(iOS 16.2, *) {
            return ActivityAuthorizationInfo().areActivitiesEnabled
        }
        #endif
        return false
    }

    /// [{id, label, start, end}] in ms since 1970. Timers no longer in the list are taken down.
    static func sync(_ items: [[String: Any]]) async {
        #if canImport(ActivityKit) && !NO_LIVE
        if #available(iOS 16.2, *) {
            var wanted: [String: (label: String, start: Date, end: Date)] = [:]
            for item in items.prefix(3) {
                guard let id = item["id"] as? String,
                      let end = (item["end"] as? NSNumber)?.doubleValue,
                      let start = (item["start"] as? NSNumber)?.doubleValue else { continue }
                let endDate = Date(timeIntervalSince1970: end / 1000)
                if endDate <= Date() { continue }
                wanted[id] = (item["label"] as? String ?? "", Date(timeIntervalSince1970: start / 1000), endDate)
            }
            for activity in Activity<TimerActivityAttributes>.activities {
                if let timer = wanted.removeValue(forKey: activity.attributes.timerId) {
                    if activity.content.state.end != timer.end {   // time was added
                        let state = TimerActivityAttributes.ContentState(start: timer.start, end: timer.end)
                        await activity.update(ActivityContent(state: state, staleDate: timer.end))
                    }
                } else {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
            }
            for (id, timer) in wanted {
                let state = TimerActivityAttributes.ContentState(start: timer.start, end: timer.end)
                _ = try? Activity.request(attributes: TimerActivityAttributes(timerId: id, label: timer.label),
                                          content: ActivityContent(state: state, staleDate: timer.end), pushType: nil)
            }
        }
        #endif
    }
}
