import Foundation
import AVFoundation
import CoreMediaIO
import CoreImage

// The parent owns the pipe. Never record, open a network listener or attach
// an audio output. Each frame has a big-endian length and source dimensions.
final class VideoSink: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let context = CIContext(options: [.cacheIntermediates: false])
    let colors = CGColorSpace(name: CGColorSpace.sRGB)!
    // Capture must never queue a backlog of old USB samples behind JPEG
    // encoding or pipe backpressure. Keep only one waiting pixel buffer.
    private let encoder = DispatchQueue(label: "com.kudium.usb-encoder", qos: .userInteractive)
    private let lock = NSLock()
    private var pending: CVPixelBuffer?
    private var encoding = false
    private var previous: Data?
    private var lastOutput: TimeInterval = 0

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lock.lock()
        pending = buffer
        if encoding { lock.unlock(); return }
        encoding = true
        lock.unlock()
        encoder.async { [self] in
            while let next = takeLatest() {
                autoreleasepool { send(CIImage(cvPixelBuffer: next), filterRepeats: true) }
            }
        }
    }

    private func takeLatest() -> CVPixelBuffer? {
        lock.lock()
        defer { lock.unlock() }
        let next = pending
        pending = nil
        if next == nil { encoding = false }
        return next
    }

    func send(_ source: CIImage, filterRepeats: Bool = false) {
        let width = source.extent.width, height = source.extent.height
        guard width > 0, height > 0 else { return }
        let scale = min(1, 1280 / max(width, height))
        let image = source.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard let jpeg = context.jpegRepresentation(of: image, colorSpace: colors,
            options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.78])
        else { return }
        write(jpeg, width: Int(width), height: Int(height), filterRepeats: filterRepeats)
    }

    func write(_ jpeg: Data, width: Int, height: Int, filterRepeats: Bool = false) {
        if filterRepeats {
            let now = ProcessInfo.processInfo.systemUptime
            if previous == jpeg && now - lastOutput < 1 { return }
            previous = jpeg
            lastOutput = now
        }
        var frame = Data()
        for value in [jpeg.count, width, height] {
            withUnsafeBytes(of: UInt32(value).bigEndian) { frame.append(contentsOf: $0) }
        }
        frame.append(jpeg)
        do { try FileHandle.standardOutput.write(contentsOf: frame) } catch { exit(0) }
    }
}

let sink = VideoSink()
if CommandLine.arguments.dropFirst().first == "--emulator" {
    streamEmulator(sink)
    exit(0)
}
if CommandLine.arguments.dropFirst().first == "--fixture" {
    let start = ProcessInfo.processInfo.systemUptime
    for index in 0..<180 {
        autoreleasepool {
            let color = CIColor(red: CGFloat(index)/180, green: 0.4, blue: 0.6)
            sink.send(CIImage(color: color).cropped(to: CGRect(x: 0, y: 0, width: 1320, height: 2868)))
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
