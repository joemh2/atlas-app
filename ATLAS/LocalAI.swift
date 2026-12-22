import Foundation
#if canImport(FoundationModels) && !NO_FM
import FoundationModels
#endif

/// ATLAS on this iPhone with no PC and no internet: Apple's on-device model (iOS 26, Apple Intelligence iPhones).
/// The page uses Claude when it can (smarter), and this when it can't.
enum LocalAI {
    static var available: Bool {
        #if canImport(FoundationModels) && !NO_FM
        if #available(iOS 26.0, *) {
            if case .available = SystemLanguageModel.default.availability { return true }
        }
        #endif
        return false
    }

    static func respond(system: String, prompt: String) async -> String? {
        #if canImport(FoundationModels) && !NO_FM
        if #available(iOS 26.0, *) {
            guard case .available = SystemLanguageModel.default.availability else { return nil }
            let session = LanguageModelSession(instructions: system)
            do {
                let response = try await session.respond(to: prompt)
                return response.content
            } catch {
                return nil
            }
        }
        #endif
        return nil
    }
}
