import SwiftUI

struct RootView: View {
    @EnvironmentObject var model: AppModel

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            if model.host.isEmpty {
                SetupView()
            } else {
                WebScreen()
            }
        }
    }
}

/// First run: find the PC that runs ATLAS, or type its address.
struct SetupView: View {
    @EnvironmentObject var model: AppModel
    @State private var address = UserDefaults.standard.string(forKey: "lastHost") ?? ""
    @State private var busy = false
    @State private var message = ""

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                Spacer(minLength: 50)
                ZStack {
                    Circle().stroke(Theme.accent.opacity(0.85), lineWidth: 2).frame(width: 88, height: 88)
                    Circle().fill(Theme.accent.opacity(0.28)).frame(width: 42, height: 42)
                }
                .shadow(color: Theme.accent.opacity(0.6), radius: 18)
                Text("ATLAS")
                    .font(.system(size: 34, weight: .light))
                    .tracking(10)
                Text("Connect to the PC that runs ATLAS. Your iPhone and the PC need to be on the same Wi-Fi.")
                    .font(.callout)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)

                Button {
                    Task { await find() }
                } label: {
                    HStack {
                        if busy { ProgressView().tint(.black) }
                        Text(busy ? "Looking for your PC…" : "Find my PC")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Theme.accent)
                .foregroundColor(.black)
                .controlSize(.large)
                .disabled(busy)

                Text("or type its address")
                    .font(.footnote)
                    .foregroundColor(.secondary)
                TextField("For example 192.168.1.20", text: $address)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .disableAutocorrection(true)
                    .padding(14)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.07)))
                Button {
                    Task { await connect() }
                } label: {
                    Text("Connect").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
                .disabled(busy || address.trimmingCharacters(in: .whitespaces).isEmpty)

                if !message.isEmpty {
                    Text(message)
                        .font(.footnote)
                        .foregroundColor(.orange)
                        .multilineTextAlignment(.center)
                }
                Text("You'll find the address in ATLAS on your PC: Settings, then Phone. If your iPhone asks about devices on your local network, choose Allow.")
                    .font(.footnote)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.top, 10)
            }
            .padding(24)
            .frame(maxWidth: 520)
            .frame(maxWidth: .infinity)
        }
    }

    @MainActor
    private func find() async {
        busy = true
        message = ""
        let found = await PCLink.shared.discover()
        busy = false
        if let host = found {
            UserDefaults.standard.set(host, forKey: "lastHost")
            model.setHost(host)
        } else {
            message = "I couldn't find ATLAS on this Wi-Fi. Check ATLAS is running on your PC (and that you allowed local network access), then try again or type the address."
        }
    }

    @MainActor
    private func connect() async {
        let host = PCLink.cleanHost(address)
        guard !host.isEmpty else { return }
        busy = true
        message = ""
        let ok = await PCLink.shared.ping(host)
        busy = false
        if ok {
            UserDefaults.standard.set(host, forKey: "lastHost")
            model.setHost(host)
        } else {
            message = "No answer from \(host). Check the address and that ATLAS is running on your PC."
        }
    }
}

/// ATLAS itself: the same interface as on the PC, plus the iPhone's own speech, Siri and notifications.
struct WebScreen: View {
    @EnvironmentObject var model: AppModel
    @State private var failed = false
    @State private var reloadToken = 0
    @State private var waking = false

    var body: some View {
        ZStack {
            AtlasWebView(host: model.host, reloadToken: reloadToken, talkRequests: model.talkRequests, failed: $failed)
                .ignoresSafeArea()
            if failed {
                VStack(spacing: 14) {
                    Image(systemName: "desktopcomputer")
                        .font(.system(size: 44))
                        .foregroundColor(Theme.accent)
                    Text("Can't reach ATLAS")
                        .font(.headline)
                    Text("Is your PC on and running ATLAS, and is this iPhone on the same Wi-Fi? (\(model.host))")
                        .font(.callout)
                        .foregroundColor(.secondary)
                        .multilineTextAlignment(.center)
                    Button {
                        wake()
                    } label: {
                        Text(waking ? "Waking your PC…" : "Turn my PC on").frame(maxWidth: 260)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Theme.accent)
                    .foregroundColor(.black)
                    .controlSize(.large)
                    .disabled(waking)
                    Button {
                        failed = false
                        reloadToken += 1
                    } label: {
                        Text("Try again").frame(maxWidth: 260)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    Button("Use a different PC") {
                        model.setHost("")
                    }
                    .font(.footnote)
                    .padding(.top, 6)
                }
                .padding(28)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Theme.background.opacity(0.97).ignoresSafeArea())
            }
        }
    }

    private func wake() {
        waking = true
        WakeOnLan.wakeSaved()
        // give the PC time to start, then try again
        Task { @MainActor in
            for _ in 0..<12 {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                if await PCLink.shared.ping(model.host, timeout: 2) {
                    failed = false
                    reloadToken += 1
                    break
                }
            }
            waking = false
        }
    }
}
