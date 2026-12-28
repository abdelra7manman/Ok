import ExpoModulesCore
import ImageIO
import Vision

public class CardTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CardText")

    // Uses the text reader built into iOS. Arabic needs a recent iOS version; older ones read Latin only.
    AsyncFunction("readLines") { (url: URL) -> [[String: Any]] in
      guard
        let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
      else {
        throw ImageUnreadableException()
      }

      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.usesLanguageCorrection = false // it "corrects" names and email addresses
      let supported = (try? request.supportedRecognitionLanguages()) ?? []
      let wanted = ["ar-SA", "en-US"].filter(supported.contains)
      if !wanted.isEmpty {
        request.recognitionLanguages = wanted
      }

      try VNImageRequestHandler(cgImage: image).perform([request])

      let width = Double(image.width)
      let height = Double(image.height)
      return (request.results ?? []).compactMap { line in
        guard let best = line.topCandidates(1).first else { return nil }
        let box = line.boundingBox // fractions of the picture, measured from the bottom left
        return [
          "text": best.string,
          "x": box.midX * width,
          "y": (1 - box.midY) * height,
          "width": box.width * width,
          "height": box.height * height
        ]
      }
    }
  }
}

internal final class ImageUnreadableException: Exception, @unchecked Sendable {
  override var reason: String {
    "Could not open the picture"
  }
}
