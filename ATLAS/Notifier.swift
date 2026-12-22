import Foundation
import UserNotifications

/// Reminders, alarms, timers and calendar alerts from ATLAS, as real iPhone notifications.
/// They ring even when the app is closed.
final class Notifier: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
    static let shared = Notifier()

    func setUp() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        Ringer.setUp()
    }

    /// A call from ATLAS (Ringer): Answer (or a tap) opens ATLAS and it starts talking; Decline stops the ringing.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let content = response.notification.request.content
        if content.categoryIdentifier == "atlas.home" && response.actionIdentifier == "wakepc" {
            _ = WakeOnLan.wakeSaved()   // home: turn the PC on (it's ready by the time you sit down)
        }
        if content.categoryIdentifier == Ringer.category, let id = content.userInfo["call"] as? String {
            if response.actionIdentifier == "decline" || response.actionIdentifier == UNNotificationDismissActionIdentifier {
                Ringer.stop(id)
            } else {
                Ringer.answer(id)
            }
        }
        completionHandler()
    }

    func show(title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let request = UNNotificationRequest(identifier: "atlas.now." + UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { _ in }
    }

    /// Replaces every upcoming ATLAS notification with this list: [{id, at (ms since 1970), title, body}].
    func replaceSchedule(_ items: [[String: Any]]) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            let old = pending.map { $0.identifier }.filter { $0.hasPrefix("atlas.at.") }
            center.removePendingNotificationRequests(withIdentifiers: old)
            let now = Date().timeIntervalSince1970
            for item in items.prefix(60) {
                guard let id = item["id"] as? String,
                      let at = (item["at"] as? NSNumber)?.doubleValue else { continue }
                let seconds = at / 1000 - now
                guard seconds > 1 else { continue }
                let content = UNMutableNotificationContent()
                content.title = item["title"] as? String ?? "ATLAS"
                content.body = item["body"] as? String ?? ""
                content.sound = .default
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
                center.add(UNNotificationRequest(identifier: "atlas.at." + id, content: content, trigger: trigger)) { _ in }
            }
        }
    }

    /// While ATLAS is open it rings and speaks reminders itself, so only show immediate notices as banners.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if notification.request.identifier.hasPrefix("atlas.now.") || notification.request.identifier.hasPrefix(Ringer.prefix) {
            completionHandler([.banner, .sound])
        } else {
            completionHandler([])
        }
    }
}
