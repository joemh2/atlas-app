import AVFoundation
import Foundation
import Speech

/// Speech recognition with the iPhone's own engine (on the device when it can). Everything runs on the main queue.
final class Listener: @unchecked Sendable {
    private var engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var tapped = false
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
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.duckOthers, .defaultToSpeaker, .allowBluetooth])
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            finishWith(text: "", error: "audio-capture")
            return
        }

        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.addsPunctuation = true
        if recognizer.supportsOnDeviceRecognition {
            req.requiresOnDeviceRecognition = true
        }
        request = req

        engine = AVAudioEngine()   // fresh each time: a reused engine can keep an old microphone format and crash
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else {
            finishWith(text: "", error: "audio-capture")
            return
        }
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            req.append(buffer)
        }
        tapped = true
        engine.prepare()
        do {
            try engine.start()
        } catch {
            finishWith(text: "", error: "audio-capture")
            return
        }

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
        if engine.isRunning {
            engine.stop()
        }
        if tapped {
            engine.inputNode.removeTap(onBus: 0)
            tapped = false
        }
    }

    private func finishWith(text: String, error: String?) {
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
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [])
        }
        done?(text, error)
    }
}
