import AVFoundation
import Speech

/// Listening for one spoken command, for "Speak to the TV" (phone/SPEC.md). An iPhone has no window of its own for this as
/// Android has, so the page shows it: [onHearing] gives the words so far and how loud it is (0 to 1).
///
/// The microphone is on only from [start] until the person falls silent, taps again or two dozen seconds pass. Where the
/// iPhone can recognise the language by itself, the voice does not leave it; else Apple's recogniser does it.
final class SpeechListener {
  enum Failure: Error {
    /// The person said no to the microphone or to speech recognition.
    case denied
    /// Nothing to listen with now: no recogniser for the language, no microphone, or a call is on.
    case unavailable
  }

  typealias Answer = (Result<[String], Failure>) -> Void

  var onHearing: ((String, Double) -> Void)?

  private static let silence: TimeInterval = 1.5
  private static let firstWord: TimeInterval = 6
  private static let longest: TimeInterval = 24

  private let engine = AVAudioEngine()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var quiet: Timer?
  private var end: Timer?
  private var guesses: [String] = []
  private var answer: Answer?

  /// Asks for what it needs the first time, then listens. [answer] comes once, on the main thread: the best guess first.
  func start(language: String, answer: @escaping Answer) {
    finish()
    self.answer = answer
    SFSpeechRecognizer.requestAuthorization { [weak self] speech in
      // Speech refused: the microphone would be of no use, so it is not asked for.
      guard speech == .authorized else {
        return DispatchQueue.main.async { self?.fail(.denied) }
      }
      AVAudioSession.sharedInstance().requestRecordPermission { microphone in
        DispatchQueue.main.async {
          guard let self, self.answer != nil else { return }
          guard microphone else { return self.fail(.denied) }
          self.listen(language)
        }
      }
    }
  }

  /// The person is done: what was heard so far is the answer.
  func finish() {
    let heard = guesses
    stop()
    answer?(.success(heard))
    answer = nil
  }

  private func fail(_ why: Failure) {
    stop()
    answer?(.failure(why))
    answer = nil
  }

  private func listen(_ language: String) {
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)), recognizer.isAvailable else {
      return fail(.unavailable)
    }
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.record, mode: .measurement, options: .duckOthers)
      try session.setActive(true, options: .notifyOthersOnDeactivation)
    } catch {
      return fail(.unavailable)
    }
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    // A device without a microphone gives an empty format, and a tap on it would stop the app.
    guard format.sampleRate > 0, format.channelCount > 0 else { return fail(.unavailable) }

    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    request.taskHint = .search
    if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
    self.request = request
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      request.append(buffer)
      let level = SpeechListener.loudness(buffer)
      DispatchQueue.main.async { self?.heard(level) }
    }
    engine.prepare()
    do {
      try engine.start()
    } catch {
      return fail(.unavailable)
    }
    task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self, self.request === request else { return }
        if let result {
          self.guesses = Array(result.transcriptions.prefix(5)).map(\.formattedString).filter { !$0.isEmpty }
          if result.isFinal { return self.finish() }
          if !self.guesses.isEmpty { self.waitForSilence(SpeechListener.silence) }
        }
        // Silence ends in an error too: what was heard before it is still the answer.
        if error != nil { self.finish() }
      }
    }
    waitForSilence(SpeechListener.firstWord)
    end = Timer.scheduledTimer(withTimeInterval: SpeechListener.longest, repeats: false) { [weak self] _ in self?.finish() }
  }

  private func heard(_ level: Double) {
    guard request != nil else { return }
    onHearing?(guesses.first ?? "", level)
  }

  private func waitForSilence(_ seconds: TimeInterval) {
    quiet?.invalidate()
    quiet = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in self?.finish() }
  }

  private func stop() {
    quiet?.invalidate()
    quiet = nil
    end?.invalidate()
    end = nil
    if request != nil {
      engine.stop()
      engine.inputNode.removeTap(onBus: 0)
      request?.endAudio()
      task?.cancel()
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    request = nil
    task = nil
    guesses = []
  }

  /// 0 for silence to 1 for a voice close by.
  private static func loudness(_ buffer: AVAudioPCMBuffer) -> Double {
    guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
    var sum: Float = 0
    for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
    let decibels = 20 * log10(max(sqrt(sum / Float(buffer.frameLength)), 1e-6))
    return Double(min(max((decibels + 50) / 40, 0), 1))
  }
}
