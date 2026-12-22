import AVFoundation

/// ATLAS's voice on the phone when the PC is off (the studio voice runs on the PC). It uses the best British voice
/// on the iPhone: for the most natural one, download an "Enhanced" or "Premium" British voice in Settings >
/// Accessibility > Spoken Content > Voices > English.
final class NativeVoice: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = NativeVoice()

    private let synth = AVSpeechSynthesizer()
    private var waiting: [ObjectIdentifier: () -> Void] = [:]

    private override init() {
        super.init()
        synth.delegate = self
    }

    static let best: AVSpeechSynthesisVoice? = {
        let british = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "en-GB" }
        func rank(_ voice: AVSpeechSynthesisVoice) -> Int {
            var score = 0
            switch voice.quality {
            case .premium:
                score += 300
            case .enhanced:
                score += 200
            default:
                score += 100
            }
            if #available(iOS 17.0, *), voice.gender == .male {
                score += 50
            }
            if voice.name.contains("Daniel") || voice.name.contains("Arthur") {
                score += 20
            }
            return score
        }
        return british.max(by: { rank($0) < rank($1) }) ?? AVSpeechSynthesisVoice(language: "en-GB")
    }()

    func speak(_ text: String, rate: Double, finished: @escaping () -> Void) {
        let session = AVAudioSession.sharedInstance()
        if session.category != .playAndRecord && session.category != .playback {
            try? session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        }
        try? session.setActive(true)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = NativeVoice.best
        let wanted = Float(rate) * AVSpeechUtteranceDefaultSpeechRate
        utterance.rate = min(max(wanted, AVSpeechUtteranceMinimumSpeechRate), AVSpeechUtteranceMaximumSpeechRate)
        utterance.pitchMultiplier = 0.95
        waiting[ObjectIdentifier(utterance)] = finished
        synth.speak(utterance)
    }

    func stop() {
        synth.stopSpeaking(at: .immediate)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        done(utterance)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        done(utterance)
    }

    private func done(_ utterance: AVSpeechUtterance) {
        let key = ObjectIdentifier(utterance)
        DispatchQueue.main.async {
            self.waiting.removeValue(forKey: key)?()
        }
    }
}
