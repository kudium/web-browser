import Foundation
import CoreImage
import IOSurface

// Xcode ships these display interfaces outside the public SDK. Resolve them
// only in the disposable capture process. Unsupported runtimes fall back to
// the normal device screenshot path without loading anything into Electron.
@objc private protocol SimulatorDisplay {
    @objc(registerScreenCallbacksWithUUID:callbackQueue:frameCallback:surfacesChangedCallback:propertiesChangedCallback:)
    func subscribe(_ id: UUID, _ queue: DispatchQueue, _ frame: @escaping @convention(block) () -> Void,
                   _ changed: @escaping @convention(block) (IOSurface?, IOSurface?) -> Void,
                   _ properties: @escaping @convention(block) (AnyObject?) -> Void)
    @objc(uiOrientation) func orientation() -> UInt32
    @objc(screenType) func displayType() -> UInt64
}

private func object(_ receiver: NSObject, _ name: String) -> NSObject? {
    let selector = NSSelectorFromString(name)
    guard receiver.responds(to: selector) else { return nil }
    return receiver.perform(selector)?.takeUnretainedValue() as? NSObject
}

final class SimulatorFeed {
    private let sink: VideoSink
    private let queue = DispatchQueue(label: "com.kudium.simulator.display", qos: .userInteractive)
    private let device: NSObject
    private let io: NSObject
    private var displays: [NSObject] = []
    private var lastID: IOSurfaceID = 0
    private var seed: UInt32 = 0
    private var lastFrame = 0.0
    private var checkedBoot = 0.0
    private var orientation: UInt32 = 1
    private var timer: DispatchSourceTimer?
    // Collapse bursts of display callbacks while the encoder is busy.
    private lazy var updates = DispatchSource.makeUserDataAddSource(queue: queue)

    init?(_ id: String, _ sink: VideoSink) {
        let developer = "/Applications/Xcode.app/Contents/Developer"
        for binary in ["/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator",
                       developer + "/Library/PrivateFrameworks/CoreSimulator.framework/CoreSimulator",
                       developer + "/../SharedFrameworks/SimulatorKit.framework/SimulatorKit",
                       developer + "/Library/PrivateFrameworks/SimulatorKit.framework/SimulatorKit"] {
            _ = dlopen(binary, RTLD_NOW | RTLD_LOCAL)
        }
        let service = NSSelectorFromString("sharedServiceContextForDeveloperDir:error:")
        let defaults = NSSelectorFromString("defaultDeviceSetWithError:")
        guard let uuid = UUID(uuidString: id),
              let api = NSClassFromString("SimServiceContext") as? NSObject.Type,
              api.responds(to: service),
              let context = api.perform(service, with: developer, with: nil)?.takeUnretainedValue() as? NSObject,
              context.responds(to: defaults),
              let set = context.perform(defaults, with: nil)?.takeUnretainedValue() as? NSObject,
              let devices = object(set, "devices") as? [NSObject],
              let match = devices.first(where: { (object($0, "UDID") as? UUID) == uuid }),
              object(match, "stateString") as? String == "Booted",
              let connection = object(match, "io") else { return nil }
        self.device = match
        self.io = connection
        self.sink = sink
    }

    func start() {
        let update = NSSelectorFromString("updateIOPorts")
        if io.responds(to: update) { io.perform(update) }
        guard let ports = object(io, "deviceIOPorts") as? [NSObject] else { exit(10) }
        for port in ports {
            guard object(port, "portIdentifier") as? String == "com.apple.framebuffer.display",
                  let display = object(port, "descriptor"),
                  display.responds(to: #selector(SimulatorDisplay.subscribe)) else { continue }
            if let properties = object(display, "screenProperties"),
               let type = (properties as AnyObject).displayType?(), type != 0 { continue }
            displays.append(display)
            let changed = { [weak self] in self?.updates.add(data: 1); return () }
            (display as AnyObject).subscribe(UUID(), queue, changed, { _,_ in changed() }, { _ in changed() })
        }
        guard !displays.isEmpty else { exit(11) }
        updates.setEventHandler { [weak self] in autoreleasepool { self?.sample() } }
        updates.resume()
        // Keep a fallback for runtimes that omit notifications and idle heartbeats.
        let clock = DispatchSource.makeTimerSource(queue: queue)
        clock.schedule(deadline: .now(), repeating: .nanoseconds(1_000_000_000 / 60), leeway: .milliseconds(1))
        clock.setEventHandler { [weak self] in autoreleasepool { self?.sample() } }
        timer = clock
        clock.resume()
    }

    private func sample() {
        let now = ProcessInfo.processInfo.systemUptime
        if now - checkedBoot >= 1 {
            guard object(device, "stateString") as? String == "Booted" else { exit(0) }
            checkedBoot = now
        }
        var best: (NSObject, IOSurface)?
        for display in displays {
            guard let surface = (object(display, "maskedFramebufferSurface") ??
                                 object(display, "framebufferSurface")) as? IOSurface else { continue }
            if let (_, current) = best, IOSurfaceGetWidth(current) * IOSurfaceGetHeight(current) >=
                IOSurfaceGetWidth(surface) * IOSurfaceGetHeight(surface) { continue }
            best = (display, surface)
        }
        guard let (display, surface) = best else { return }
        let currentSeed = IOSurfaceGetSeed(surface), currentID = IOSurfaceGetID(surface)
        let properties = object(display, "screenProperties")
        let rotation = (properties as AnyObject?)?.orientation?() ?? 1
        guard currentID != lastID || currentSeed != seed || rotation != orientation || now-lastFrame >= 1 else { return }
        var buffer: Unmanaged<CVPixelBuffer>?
        guard CVPixelBufferCreateWithIOSurface(nil, surface, nil, &buffer) == kCVReturnSuccess,
              let buffer else { return }
        var image = CIImage(cvPixelBuffer: buffer.takeRetainedValue())
        if rotation == 2 { image = image.oriented(.down) }
        if rotation == 3 { image = image.oriented(.left) }
        if rotation == 4 { image = image.oriented(.right) }
        sink.send(image, filterRepeats: true)
        lastID = currentID
        seed = currentSeed
        lastFrame = now
        orientation = rotation
    }
}
