// Prints what Apple's text reader sees, with the settings used in modules/card-text/ios.
import Foundation
import ImageIO
import Vision

for path in CommandLine.arguments.dropFirst() {
  let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil)!
  let image = CGImageSourceCreateImageAtIndex(source, 0, nil)!
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false
  let supported = try request.supportedRecognitionLanguages()
  request.recognitionLanguages = ["ar-SA", "en-US"].filter(supported.contains)
  print(path, request.recognitionLanguages)
  try VNImageRequestHandler(cgImage: image).perform([request])
  for line in request.results ?? [] {
    print("  ", line.topCandidates(1).first?.string ?? "")
  }
}
