import AVFoundation
import Foundation
import Speech

/// Speech recognition with the iPhone's own engine (on the device when it can). The audio starts and stops on its own queue
/// (it can take most of a second, and on the main queue that froze the app); everything else runs on the main queue.
final class Listener: @unchecked Sendable {
    private var engine: AVAudioEngine?
    private let audio = DispatchQueue(label: "atlas.audio", qos: .userInitiated)
    private var turn = 0
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var timeoutWork: DispatchWorkItem?
    private var silenceWork: DispatchWorkItem?
    private var onDone: ((String, String?) -> Void)?
    private var onPartial: ((String) -> Void)?
    private var lastText = ""

    func start(locale: String, timeout: Double, onPartial: @escaping (String) -> Void, onDone: @escaping (String, String?) -> Void) {
        finishWith(text: "", error: "aborted")  // stop anything still running
        self.onDone = onDone
        self.onPartial = onPartial
        lastText = ""
        if SFSpeechRecognizer.authorizationStatus() == .authorized && AVAudioSession.sharedInstance().recordPermission == .granted {
            begin(locale: locale, timeout: timeout)
            return
        }
        SFSpeechRecognizer.requestAuthorization { status in
            DispatchQueue.main.async {
                guard status == .authorized else {
                    self.finishWith(text: "", error: "not-allowed")
                    return
                }
                AVAudioSession.sharedInstance().requestRecordPermission { granted in
                    DispatchQueue.main.async {
                        if granted {
                            self.begin(locale: locale, timeout: timeout)
                        } else {
                            self.finishWith(text: "", error: "not-allowed")
                        }
                    }
                }
            }
        }
    }

    private func begin(locale: String, timeout: Double) {
        guard onDone != nil else { return }  // cancelled while asking for permission
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: locale)) ?? SFSpeechRecognizer(),
              recognizer.isAvailable else {
            finishWith(text: "", error: "network")
            return
        }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.addsPunctuation = true
        if recognizer.supportsOnDeviceRecognition {
            req.requiresOnDeviceRecognition = true
        }
        request = req
        turn += 1
        let mine = turn
        audio.async { [weak self] in
            let engine = AVAudioEngine()   // fresh each time: a reused engine can keep an old microphone format and crash
            var ok = false
            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playAndRecord, mode: .default, options: [.duckOthers, .defaultToSpeaker, .allowBluetooth])
                try session.setActive(true)
                let input = engine.inputNode
                let format = input.outputFormat(forBus: 0)
                if format.sampleRate > 0 {
                    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                        req.append(buffer)
                    }
                    engine.prepare()
                    try engine.start()
                    ok = true
                }
            } catch {
                ok = false
            }
            let started = ok
            DispatchQueue.main.async {
                guard let self = self else { return }
                guard self.turn == mine, self.onDone != nil else {   // cancelled while it was starting
                    self.stop(engine)
                    return
                }
                guard started else {
                    self.finishWith(text: "", error: "audio-capture")
                    return
                }
                self.engine = engine
                self.recognize(recognizer, req, timeout: timeout)
            }
        }
    }

    private func recognize(_ recognizer: SFSpeechRecognizer, _ req: SFSpeechAudioBufferRecognitionRequest, timeout: Double) {
        task = recognizer.recognitionTask(with: req) { [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let isFinal = result?.isFinal ?? false
            let failed = error != nil
            DispatchQueue.main.async {
                guard let self = self, self.onDone != nil else { return }
                if let text = text {
                    self.lastText = text
                    self.onPartial?(text)
                    self.armSilence()
                    if isFinal {
                        self.finishWith(text: text, error: nil)
                    }
                } else if failed {
                    self.finishWith(text: self.lastText, error: self.lastText.isEmpty ? "no-speech" : nil)
                }
            }
        }

        let work = DispatchWorkItem { [weak self] in
            guard let self = self, self.onDone != nil else { return }
            if self.lastText.isEmpty {
                self.finishWith(text: "", error: "no-speech")
            } else {
                self.finish()
            }
        }
        timeoutWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + max(3, timeout), execute: work)
    }

    /// After you stop talking for a moment, stop listening and use what was said.
    private func armSilence() {
        silenceWork?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.finish() }
        silenceWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2, execute: work)
    }

    /// Stop recording; the recognizer then delivers its final text.
    func finish() {
        guard onDone != nil else { return }
        stopAudio()
        request?.endAudio()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
            guard let self = self, self.onDone != nil else { return }
            self.finishWith(text: self.lastText, error: self.lastText.isEmpty ? "no-speech" : nil)
        }
    }

    func cancel() {
        finishWith(text: "", error: "aborted")
    }

    private func stopAudio() {
        guard let running = engine else { return }
        engine = nil
        stop(running)
    }

    private func stop(_ engine: AVAudioEngine) {
        audio.async {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
    }

    private func finishWith(text: String, error: String?) {
        turn += 1
        timeoutWork?.cancel()
        silenceWork?.cancel()
        stopAudio()
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        let done = onDone
        onDone = nil
        onPartial = nil
        if done != nil {
            // back to normal playback so ATLAS's voice is loud and clear
            audio.async {
                try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [])
            }
        }
        done?(text, error)
    }
}
