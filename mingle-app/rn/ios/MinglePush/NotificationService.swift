import ImageIO
import Intents
import UserNotifications

/// Puts the person's profile photo on a push before it shows (owner,
/// 2026-12-29). The server asks for this run with `mutable-content` and sends
/// the photo's address as `actorImage`; a chat message also carries
/// `photoTitle` / `photoBody` (the name, and the message alone).
///
/// iOS draws the sender's photo in place of the app icon only for a
/// "communication notification": content updated from an INSendMessageIntent,
/// in an app with the communication-notifications entitlement. On any failure
/// the push shows exactly as it was sent.
final class NotificationService: UNNotificationServiceExtension {
    private static let photoPixels = 240
    private static let downloadTimeout: TimeInterval = 10

    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var original: UNNotificationContent?
    private var download: URLSessionDataTask?

    override func didReceive(
        _ request: UNNotificationRequest,
        withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
    ) {
        self.contentHandler = contentHandler
        original = request.content
        let userInfo = request.content.userInfo
        guard let address = userInfo["actorImage"] as? String,
              address.hasPrefix("https://"),
              let url = URL(string: address)
        else {
            deliver(request.content)
            return
        }
        let photoRequest = URLRequest(url: url, timeoutInterval: Self.downloadTimeout)
        download = URLSession.shared.dataTask(with: photoRequest) { [weak self] data, response, _ in
            guard let self else { return }
            let isOK = (response as? HTTPURLResponse)?.statusCode == 200
            let photo = isOK ? data.flatMap(Self.squarePhoto) : nil
            self.deliver(photo.map { Self.content(request.content, with: $0) } ?? request.content)
        }
        download?.resume()
    }

    override func serviceExtensionTimeWillExpire() {
        download?.cancel()
        if let original { deliver(original) }
    }

    private func deliver(_ content: UNNotificationContent) {
        DispatchQueue.main.async {
            self.contentHandler?(content)
            self.contentHandler = nil
        }
    }

    private static func content(_ content: UNNotificationContent, with photo: Data) -> UNNotificationContent {
        let userInfo = content.userInfo
        let title = userInfo["photoTitle"] as? String ?? content.title
        let body = userInfo["photoBody"] as? String ?? content.body
        let actorId = userInfo["actorId"] as? String ?? ""
        let sender = INPerson(
            personHandle: INPersonHandle(value: actorId, type: .unknown),
            nameComponents: nil,
            displayName: title,
            image: INImage(imageData: photo),
            contactIdentifier: nil,
            customIdentifier: actorId
        )
        let intent = INSendMessageIntent(
            recipients: nil,
            outgoingMessageType: .outgoingMessageText,
            content: body,
            speakableGroupName: nil,
            conversationIdentifier: userInfo["conversationId"] as? String ?? actorId,
            serviceName: nil,
            sender: sender,
            attachments: nil
        )
        guard let updated = try? content.updating(from: intent),
              let result = updated.mutableCopy() as? UNMutableNotificationContent
        else { return content }
        result.body = body
        return result
    }

    /// The middle square of the photo, small enough for the extension's 24 MB.
    private static func squarePhoto(_ data: Data) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              width > 0, height > 0
        else { return nil }
        // The thumbnail limit is for the long side; the short side should come out at photoPixels.
        let longSide = photoPixels * max(width, height) / min(width, height)
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: min(longSide, 1024),
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let side = min(image.width, image.height)
        let square = CGRect(x: (image.width - side) / 2, y: (image.height - side) / 2, width: side, height: side)
        guard let cropped = image.cropping(to: square) else { return nil }
        let output = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(output, "public.jpeg" as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(destination, cropped, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        return CGImageDestinationFinalize(destination) ? output as Data : nil
    }
}
