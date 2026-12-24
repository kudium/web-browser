import Foundation
import AVFoundation
import CoreMediaIO
import CoreImage

// The parent owns the pipe. Never record, open a network listener or attach
// an audio output. Each frame has a big-endian length and source dimensions.
final class VideoSink: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let context = CIContext(options: [.cacheIntermediates: false])
    let colors = CGColorSpace(name: CGColorSpace.sRGB)!
    // Capture must never queue a backlog of old USB samples behind video
    // encoding or pipe backpressure. Keep only one waiting pixel buffer.
    private let encoder = DispatchQueue(label: "com.kudium.usb-encoder", qos: .userInteractive)
    private let lock = NSLock()
    private let hardware = CommandLine.arguments.contains("--usb-h264") ? USBVideo() : nil
    private let metrics = CommandLine.arguments.contains("--usb-h264") || CommandLine.arguments.contains("--usb-jpeg")
    private var pending: (CVPixelBuffer, Double, Double)?
    private var encoding = false
    private var previous: Data?
    private var lastOutput: TimeInterval = 0

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let arrived = ProcessInfo.processInfo.systemUptime
        let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        let age = CMTimeGetSeconds(CMTimeSubtract(CMClockGetTime(CMClockGetHostTimeClock()), pts))
        lock.lock()
        pending = (buffer, arrived, age)
        if encoding { lock.unlock(); return }
        encoding = true
        lock.unlock()
        encoder.async { [self] in
            while let next = takeLatest() {
                autoreleasepool { sendUSB(next.0, arrived: next.1, age: next.2) }
            }
        }
    }

    private func takeLatest() -> (CVPixelBuffer, Double, Double)? {
        lock.lock()
        defer { lock.unlock() }
        let next = pending
        pending = nil
        if next == nil { encoding = false }
        return next
    }

    func sendUSB(_ buffer: CVPixelBuffer, arrived: Double, age: Double) {
        let start = ProcessInfo.processInfo.systemUptime
        let video = hardware?.encode(buffer)
        guard let bytes = video ?? jpeg(CIImage(cvPixelBuffer: buffer)) else { return }
        let width = CVPixelBufferGetWidth(buffer), height = CVPixelBufferGetHeight(buffer)
        guard metrics else { write(bytes, width: width, height: height, filterRepeats: true); return }
        // Compare only the encoded content. Per-frame clocks must not
        // invalidate duplicate suppression on a stationary phone.
        if repeated(bytes) { return }
        let now = ProcessInfo.processInfo.systemUptime
        // KDVH/KDVJ, host sample age, queue and encode microseconds, send time in Unix ms.
        var packet = Data((video == nil ? "KDVJ" : "KDVH").utf8)
        for seconds in [age, start - arrived, now - start] {
            let us = seconds.isFinite && seconds >= 0 && seconds < 10 ? UInt32(seconds * 1e6) : UInt32.max
            withUnsafeBytes(of: us.bigEndian) { packet.append(contentsOf: $0) }
        }
        withUnsafeBytes(of: UInt64(Date().timeIntervalSince1970 * 1000).bigEndian) { packet.append(contentsOf: $0) }
        packet.append(bytes)
        write(packet, width: width, height: height)
    }

    func send(_ source: CIImage, filterRepeats: Bool = false) {
        let width = source.extent.width, height = source.extent.height
        guard let bytes = jpeg(source) else { return }
        write(bytes, width: Int(width), height: Int(height), filterRepeats: filterRepeats)
    }

    private func jpeg(_ source: CIImage) -> Data? {
        let width = source.extent.width, height = source.extent.height
        guard width > 0, height > 0 else { return nil }
        let scale = min(1, 1280 / max(width, height))
        let image = source.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        return context.jpegRepresentation(of: image, colorSpace: colors,
            options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.78])
    }

    private func repeated(_ bytes: Data) -> Bool {
        let now = ProcessInfo.processInfo.systemUptime
        if previous == bytes && now - lastOutput < 1 { return true }
        previous = bytes
        lastOutput = now
        return false
    }

    func write(_ bytes: Data, width: Int, height: Int, filterRepeats: Bool = false) {
        if filterRepeats && repeated(bytes) { return }
        var frame = Data()
        for value in [bytes.count, width, height] {
            withUnsafeBytes(of: UInt32(value).bigEndian) { frame.append(contentsOf: $0) }
        }
        frame.append(bytes)
        do { try FileHandle.standardOutput.write(contentsOf: frame) } catch { exit(0) }
    }
}

let sink = VideoSink()
if CommandLine.arguments.dropFirst().first == "--emulator" {
    streamEmulator(sink)
    exit(0)
}
if CommandLine.arguments.dropFirst().first == "--fixture" {
    // Pre-render moving high-contrast content so drawing the fixture does
    // not count against the USB encoder's time budget.
    var images = [CVPixelBuffer]()
    for offset in 0..<8 {
        let pattern = CIFilter(name: "CICheckerboardGenerator", parameters: [
            "inputCenter": CIVector(x: 0, y: CGFloat(offset * 7)), "inputWidth": 58.0,
            "inputColor0": CIColor(red: 0.08, green: 0.18, blue: 0.32),
            "inputColor1": CIColor(red: 0.85, green: 0.9, blue: 0.93)
        ])!.outputImage!.cropped(to: CGRect(x: 0, y: 0, width: 1320, height: 2868))
        var buffer: CVPixelBuffer?
        guard CVPixelBufferCreate(nil, 1320, 2868, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
            [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &buffer) == noErr,
            let pixel = buffer else { exit(12) }
        sink.context.render(pattern, to: pixel)
        images.append(pixel)
    }
    let start = ProcessInfo.processInfo.systemUptime
    for index in 0..<180 {
        autoreleasepool {
            sink.sendUSB(images[index % images.count], arrived: ProcessInfo.processInfo.systemUptime, age: 0)
        }
        Thread.sleep(forTimeInterval: max(0, start + Double(index+1)/60 - ProcessInfo.processInfo.systemUptime))
    }
    exit(0)
}
guard let id = readLine(), !id.isEmpty else { exit(1) }
if CommandLine.arguments.dropFirst().first == "--simulator" {
    guard let feed = SimulatorFeed(id, sink) else { exit(9) }
    DispatchQueue.global().async { _ = readLine(); exit(0) }
    feed.start()
    withExtendedLifetime(feed) { RunLoop.main.run() }
    exit(0)
}
// macOS can use an opaque capture UUID unrelated to the device UDID.
// Only accept a name when both discovery layers see one unambiguous phone.
let expectedName = readLine() ?? ""
func normalized(_ id: String) -> String { id.lowercased().replacingOccurrences(of: "-", with: "") }
var address = CMIOObjectPropertyAddress(
    mSelector: CMIOObjectPropertySelector(kCMIOHardwarePropertyAllowScreenCaptureDevices),
    mScope: CMIOObjectPropertyScope(kCMIOObjectPropertyScopeGlobal),
    mElement: CMIOObjectPropertyElement(kCMIOObjectPropertyElementMain))
var enabled: UInt32 = 1
guard CMIOObjectSetPropertyData(CMIOObjectID(kCMIOObjectSystemObject), &address, 0, nil,
    UInt32(MemoryLayout<UInt32>.size), &enabled) == noErr else { exit(2) }

func findScreen() -> AVCaptureDevice? {
    let type: AVCaptureDevice.DeviceType
    if #available(macOS 14, *) { type = .external } else { type = .externalUnknown }
    let deadline = Date().addingTimeInterval(5)
    repeat {
        let devices = AVCaptureDevice.DiscoverySession(deviceTypes: [type], mediaType: .muxed,
                                                         position: .unspecified).devices
        if let match = devices.first(where: { normalized($0.uniqueID) == normalized(id) }) { return match }
        if !expectedName.isEmpty, devices.count == 1, let only = devices.first,
           only.localizedName == expectedName { return only }
        RunLoop.current.run(until: Date().addingTimeInterval(0.2))
    } while Date() < deadline
    return nil
}
guard let screen = findScreen() else { exit(3) }
guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else { exit(4) }
let session = AVCaptureSession()
guard let input = try? AVCaptureDeviceInput(device: screen), session.canAddInput(input) else { exit(5) }
session.addInput(input)
let output = AVCaptureVideoDataOutput()
output.alwaysDiscardsLateVideoFrames = true
// Let Core Image sample native bi-planar video when available. Avoid a
// full-resolution BGRA conversion before scaling the preview.
let formats = output.availableVideoPixelFormatTypes
let format = [kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
              kCVPixelFormatType_420YpCbCr8BiPlanarFullRange].first(where: formats.contains)
output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: format ?? kCVPixelFormatType_32BGRA]
output.setSampleBufferDelegate(sink, queue: DispatchQueue(label: "com.kudium.usb-video", qos: .userInteractive))
guard session.canAddOutput(output) else { exit(6) }
session.addOutput(output)
DispatchQueue.global().async { _ = readLine(); exit(0) }
session.startRunning()
RunLoop.main.run()
