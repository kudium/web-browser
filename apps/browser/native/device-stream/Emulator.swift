import Foundation
import ImageIO

// The SDK maps one mutable RGBA surface. Copy it immediately on notification
// so the next display update cannot change pixels during JPEG encoding.
func streamEmulator(_ sink: VideoSink) {
    let name = "/kud-" + UUID().uuidString.prefix(24)
    let size = 1080 * 1080 * 4
    let fd = createPreviewMemory(String(name))
    guard fd >= 0 else { return }
    var linked = true
    defer {
        if linked { shm_unlink(String(name)) }
        close(fd)
    }
    guard ftruncate(fd, off_t(size)) == 0,
          let address = mmap(nil, size, PROT_READ, MAP_SHARED, fd, 0),
          address != MAP_FAILED else { return }
    defer { munmap(address, size) }
    // The parent sends dimensions only after the emulator has mapped the region.
    FileHandle.standardError.write(Data((name + "\n").utf8))
    while let line = readLine() {
        let dimensions = line.split(separator: " ").compactMap { Int($0) }
        guard dimensions.count == 2, dimensions.allSatisfy({ (1...1080).contains($0) }) else { return }
        if linked { linked = shm_unlink(String(name)) != 0 }
        let w = dimensions[0], h = dimensions[1]
        autoreleasepool {
            let pixels = Data(bytes: address, count: w * h * 4)
            let jpeg = NSMutableData()
            guard let provider = CGDataProvider(data: pixels as CFData),
                  let frame = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32,
                    bytesPerRow: w * 4, space: sink.colors,
                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue),
                    provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
                  let destination = CGImageDestinationCreateWithData(jpeg, "public.jpeg" as CFString, 1, nil)
                else { return }
            CGImageDestinationAddImage(destination, frame, [kCGImageDestinationLossyCompressionQuality: 0.82] as CFDictionary)
            if CGImageDestinationFinalize(destination) {
                sink.write(jpeg as Data, width: w, height: h, filterRepeats: true)
            }
        }
        FileHandle.standardError.write(Data([10]))
    }
}
