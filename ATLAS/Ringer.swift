import Foundation
import SwiftUI
import UserNotifications
#if canImport(AlarmKit) && !NO_ALARMKIT
import ActivityKit
import AlarmKit
import AppIntents
#endif

extension Notification.Name {
    /// You answered a call from ATLAS: the page takes it from there (it speaks, then listens).
    static let atlasAnswer = Notification.Name("atlas.answer")
}

/// ATLAS rings this iPhone like a phone call, by itself, so it can call you even when your PC is off.
/// iOS 26 and later: a full-screen call alert that rings through Silent mode, with Answer and Decline.
/// Earlier iOS: a ringing notification, repeated for about a minute and a half, with Answer and Decline.
enum Ringer {
    static let category = "atlas.call"
    static let prefix = "atlas.ring."
    static let answerKey = "atlas.answer"

    typealias Ring = (id: String, date: Date, title: String, body: String)

    static func setUp() {
        let answer = UNNotificationAction(identifier: "answer", title: "Answer", options: [.foreground])
        let decline = UNNotificationAction(identifier: "decline", title: "Decline", options: [.destructive])
        let call = UNNotificationCategory(identifier: category, actions: [answer, decline], intentIdentifiers: [], options: [])
        // 4.6: arriving home offers to turn on the PC (Geo), without opening the app
        let wake = UNNotificationAction(identifier: "wakepc", title: "Turn on my PC", options: [])
        let home = UNNotificationCategory(identifier: "atlas.home", actions: [wake], intentIdentifiers: [], options: [])
        UNUserNotificationCenter.current().setNotificationCategories([call, home])
    }

    /// Replaces every booked call with this list: [{id, at (ms since 1970), title, body}].
    static func replace(_ items: [[String: Any]]) {
        let rings: [Ring] = items.compactMap { item in
            guard let id = item["id"] as? String, let at = (item["at"] as? NSNumber)?.doubleValue else { return nil }
            let date = Date(timeIntervalSince1970: at / 1000)
            guard date.timeIntervalSinceNow > 2 else { return nil }
            return (id, date, item["title"] as? String ?? "ATLAS is calling", item["body"] as? String ?? "")
        }
        #if canImport(AlarmKit) && !NO_ALARMKIT
        if #available(iOS 26.0, *) {
            Task {
                let ok = await AlarmCalls.replace(rings)
                notify(ok ? [] : rings)   // AlarmKit rings them; if it isn't allowed, notifications do
            }
            return
        }
        #endif
        notify(rings)
    }

    static func notify(_ rings: [Ring]) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            center.removePendingNotificationRequests(withIdentifiers: pending.map { $0.identifier }.filter { $0.hasPrefix(prefix) })
            for ring in rings.prefix(12) {
                for k in 0..<4 {   // it keeps ringing for about a minute and a half, like a call
                    let content = UNMutableNotificationContent()
                    content.title = ring.title
                    content.body = ring.body.isEmpty ? "Answer to talk to ATLAS." : ring.body
                    content.sound = UNNotificationSound(named: UNNotificationSoundName("atlas-ring.wav"))
                    content.categoryIdentifier = category
                    content.userInfo = ["call": ring.id]
                    if #available(iOS 15.0, *) { content.interruptionLevel = .timeSensitive }
                    let seconds = max(1, ring.date.timeIntervalSinceNow + Double(k) * 25)
                    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
                    center.add(UNNotificationRequest(identifier: "\(prefix)\(ring.id).\(k)", content: content, trigger: trigger)) { _ in }
                }
            }
        }
    }

    /// Answered or declined: the rest of that call's rings stop.
    static func stop(_ id: String) {
        let ids = (0..<4).map { "\(prefix)\(id).\($0)" }
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ids)
        center.removeDeliveredNotifications(withIdentifiers: ids)
    }

    /// Answered: remember it (the page may still be starting) and tell the page.
    static func answer(_ id: String) {
        stop(id)
        UserDefaults.standard.set(id, forKey: answerKey)
        NotificationCenter.default.post(name: .atlasAnswer, object: id)
    }

    /// The call answered while the page wasn't ready yet, once.
    static func takeAnswer() -> String? {
        guard let id = UserDefaults.standard.string(forKey: answerKey) else { return nil }
        UserDefaults.standard.removeObject(forKey: answerKey)
        return id
    }
}

#if canImport(AlarmKit) && !NO_ALARMKIT
@available(iOS 26.0, *)
struct CallMetadata: AlarmMetadata {}

@available(iOS 26.0, *)
enum AlarmCalls {
    static let key = "atlas.alarmCalls"   // ATLAS's call id -> the alarm's id

    /// Books each call as a system alarm. False when alarms aren't allowed (notifications ring instead).
    static func replace(_ rings: [Ringer.Ring]) async -> Bool {
        let manager = AlarmManager.shared
        var state = manager.authorizationState
        if state == .notDetermined {
            state = (try? await manager.requestAuthorization()) ?? .denied
        }
        guard state == .authorized else { return false }
        let old = UserDefaults.standard.dictionary(forKey: key) as? [String: String] ?? [:]
        for (_, alarm) in old {
            if let uuid = UUID(uuidString: alarm) { try? manager.cancel(id: uuid) }
        }
        var booked: [String: String] = [:]
        for ring in rings.prefix(12) {
            let uuid = UUID()
            let alert = AlarmPresentation.Alert(
                title: LocalizedStringResource(stringLiteral: ring.title),
                stopButton: AlarmButton(text: "Decline", textColor: .white, systemImageName: "phone.down.fill"),
                secondaryButton: AlarmButton(text: "Answer", textColor: .white, systemImageName: "phone.fill"),
                secondaryButtonBehavior: .custom)
            let attributes = AlarmAttributes<CallMetadata>(presentation: AlarmPresentation(alert: alert), metadata: CallMetadata(),
                                                           tintColor: Color(red: 1, green: 0.23, blue: 0.19))
            let config = AlarmManager.AlarmConfiguration<CallMetadata>(countdownDuration: nil, schedule: .fixed(ring.date),
                                                                       attributes: attributes, stopIntent: nil,
                                                                       secondaryIntent: AnswerCallIntent(call: ring.id), sound: .default)
            do {
                _ = try await manager.schedule(id: uuid, configuration: config)
                booked[ring.id] = uuid.uuidString
            } catch {
                continue
            }
        }
        UserDefaults.standard.set(booked, forKey: key)
        return true
    }
}

/// "Answer" on ATLAS's call alert: opens the app, and ATLAS starts talking.
@available(iOS 26.0, *)
struct AnswerCallIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Answer ATLAS"
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Call")
    var call: String

    init() { call = "" }
    init(call: String) { self.call = call }

    @MainActor
    func perform() async throws -> some IntentResult {
        Ringer.answer(call)
        return .result()
    }
}
#endif
