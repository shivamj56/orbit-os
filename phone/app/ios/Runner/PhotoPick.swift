import ImageIO
import PhotosUI
import UIKit
import UniformTypeIdentifiers

/// One picture of the person's choosing, for the TV's Home (phone/SPEC.md, "Home's look"; android's PhotoPick.kt). The
/// iPhone's own picker shows the pictures and hands Orbit the chosen one alone, so there is no permission to ask for. It
/// is made small enough for a TV and saved anew, which also leaves out what a photo says about itself.
final class PhotoPick: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  /// The longer side: enough to choose a part of the picture and still fill a full HD screen.
  private static let longest = 2560

  private var finish: ((Data?) -> Void)?

  /// Shows the picker; [done] gets the picture as a JPEG, or nil when none was chosen or it could not be read.
  func start(_ done: @escaping (Data?) -> Void) {
    // A picker that is still up belongs to an earlier question: that one gets its answer.
    answer(nil)
    guard let above = PhotoPick.front() else { return done(nil) }
    finish = done
    var wanted = PHPickerConfiguration()
    wanted.filter = .images
    wanted.selectionLimit = 1
    let picker = PHPickerViewController(configuration: wanted)
    picker.delegate = self
    above.present(picker, animated: true)
    // Drawn down with a finger, the picker tells its own delegate nothing.
    picker.presentationController?.delegate = self
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard let chosen = results.first?.itemProvider, chosen.hasItemConformingToTypeIdentifier(UTType.image.identifier) else {
      return answer(nil)
    }
    chosen.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
      let picture = data.flatMap(PhotoPick.jpeg)
      DispatchQueue.main.async { self.answer(picture) }
    }
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    answer(nil)
  }

  private func answer(_ picture: Data?) {
    finish?(picture)
    finish = nil
  }

  private static func jpeg(_ data: Data) -> Data? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: longest,
    ]
    guard let picture = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return UIImage(cgImage: picture).jpegData(compressionQuality: 0.9)
  }

  private static func front() -> UIViewController? {
    let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }
    var top = (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController
    while let next = top?.presentedViewController { top = next }
    return top
  }
}
