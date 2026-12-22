import AVFoundation
import SwiftUI
import UIKit

@main
struct ATLASApp: App {
    @StateObject private var model = AppModel.shared

    init() {
        Notifier.shared.setUp()
        Task { @MainActor in Geo.shared.watchLeaving() }   // iOS also starts the app for this, in the background, when you leave
        // ATLAS's voice plays even when the ring/silent switch is on silent
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [])
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(model)
                .preferredColorScheme(.dark)
                .onOpenURL { url in
                    // the Home Screen widget: tap to talk
                    if url.scheme == "atlasapp" {
                        model.requestTalk()
                    }
                }
        }
    }
}

/// What the app remembers: which PC to talk to, and requests from Siri to start listening.
@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()

    @Published var host: String
    @Published var talkRequests = 0

    private init() {
        host = UserDefaults.standard.string(forKey: "host") ?? ""
    }

    func setHost(_ value: String) {
        host = value
        UserDefaults.standard.set(value, forKey: "host")
    }

    func requestTalk() {
        talkRequests += 1
    }
}

enum Theme {
    // 4.6: the app's own screens match the page's Red look (red light on true black)
    static let background = Color(red: 0, green: 0, blue: 0)
    static let accent = Color(red: 1.0, green: 0.23, blue: 0.19)
    static let backgroundUI = UIColor(red: 0, green: 0, blue: 0, alpha: 1)
}
