import AppIntents
import Foundation

/// "Hey Siri, ask ATLAS" – Siri asks what you want, ATLAS on your PC answers.
struct AskAtlasIntent: AppIntent {
    static let title: LocalizedStringResource = "Ask ATLAS"
    static let description: IntentDescription? = IntentDescription("Ask ATLAS a question or give it a command, like turning off the lights.")

    @Parameter(title: "Request", requestValueDialog: IntentDialog("What would you like?"))
    var request: String

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let answer = await PCLink.shared.ask(request)
        return .result(value: answer, dialog: IntentDialog(stringLiteral: answer))
    }
}

/// "Hey Siri, ATLAS briefing" – your daily briefing, read by Siri.
struct BriefingIntent: AppIntent {
    static let title: LocalizedStringResource = "ATLAS briefing"
    static let description: IntentDescription? = IntentDescription("Hear your briefing: weather, your day, news and more.")

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let answer = await PCLink.shared.ask("brief me")
        return .result(value: answer, dialog: IntentDialog(stringLiteral: answer))
    }
}

/// "Hey Siri, talk to ATLAS" – opens the app, ready to listen.
struct TalkToAtlasIntent: AppIntent {
    static let title: LocalizedStringResource = "Talk to ATLAS"
    static let description: IntentDescription? = IntentDescription("Open ATLAS and start listening.")
    static let openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        AppModel.shared.requestTalk()
        return .result()
    }
}

/// "Hey Siri, wake my PC with ATLAS" – sends the Wake-on-LAN signal.
struct WakePCIntent: AppIntent {
    static let title: LocalizedStringResource = "Wake my PC"
    static let description: IntentDescription? = IntentDescription("Turn your PC on with Wake-on-LAN.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let sent = WakeOnLan.wakeSaved()
        let message = sent
            ? "Sending the wake-up signal to your PC. Give it about twenty seconds."
            : "I don't know your PC's network details yet. Open the ATLAS app once while your PC is on."
        return .result(dialog: IntentDialog(stringLiteral: message))
    }
}

struct AtlasShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AskAtlasIntent(), phrases: [
            "Ask \(.applicationName)",
            "Ask \(.applicationName) something",
            "Tell \(.applicationName)",
        ])
        AppShortcut(intent: BriefingIntent(), phrases: [
            "\(.applicationName) briefing",
            "Brief me with \(.applicationName)",
            "Get my \(.applicationName) briefing",
        ])
        AppShortcut(intent: TalkToAtlasIntent(), phrases: [
            "Talk to \(.applicationName)",
            "Open \(.applicationName) and listen",
        ])
        AppShortcut(intent: WakePCIntent(), phrases: [
            "Wake my PC with \(.applicationName)",
            "Turn on my PC with \(.applicationName)",
            "\(.applicationName) wake my computer",
        ])
    }
}
