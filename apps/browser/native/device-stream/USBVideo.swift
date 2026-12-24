import Foundation
import AVFoundation
import VideoToolbox

// Each packet is independently decodable, so every stage can discard stale
// frames, even across focus changes. Never queue inter-frame dependencies.
final class USBVideo {
    private var session: VTCompressionSession?
    private var size = (0, 0)
    private var transfer: VTPixelTransferSession?
    private var resized: CVPixelBuffer?
    private var unavailable = false

    deinit { reset() }
    private func reset() {
        if let session = session { VTCompressionSessionInvalidate(session) }
        session = nil
    }

    private func preview(_ source: CVPixelBuffer) -> CVPixelBuffer? {
        let width = CVPixelBufferGetWidth(source), height = CVPixelBufferGetHeight(source)
        let scale = 1280.0 / Double(max(width, height))
        if scale >= 1 { return source }
        let w = Int((Double(width) * scale / 2).rounded()) * 2
        let h = Int((Double(height) * scale / 2).rounded()) * 2
        if resized == nil || size != (w, h) {
            guard CVPixelBufferCreate(nil, w, h, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &resized) == noErr else { return nil }
        }
        guard let output = resized else { return nil }
        if transfer == nil { VTPixelTransferSessionCreate(allocator: nil, pixelTransferSessionOut: &transfer) }
        guard let transfer = transfer,
              VTPixelTransferSessionTransferImage(transfer, from: source, to: output) == noErr else { return nil }
        return output
    }

    func encode(_ source: CVPixelBuffer) -> Data? {
        guard !unavailable, let buffer = preview(source) else { return nil }

        let dimensions = (CVPixelBufferGetWidth(buffer), CVPixelBufferGetHeight(buffer))
        if dimensions != size {
            reset()
            size = dimensions
            let specification = [kVTVideoEncoderSpecification_RequireHardwareAcceleratedVideoEncoder: true, kVTVideoEncoderSpecification_EnableLowLatencyRateControl: true] as CFDictionary
            let status = VTCompressionSessionCreate(allocator: nil, width: Int32(size.0), height: Int32(size.1),
                codecType: kCMVideoCodecType_H264, encoderSpecification: specification,
                imageBufferAttributes: nil, compressedDataAllocator: nil, outputCallback: nil,
                refcon: nil, compressionSessionOut: &session)
            let properties: [CFString: Any] = [
                kVTCompressionPropertyKey_RealTime: true,
                kVTCompressionPropertyKey_AllowFrameReordering: false,
                kVTCompressionPropertyKey_MaxKeyFrameInterval: 1,
                kVTCompressionPropertyKey_ProfileLevel: kVTProfileLevel_H264_Main_AutoLevel,
                kVTCompressionPropertyKey_AverageBitRate: 20000000,
                kVTCompressionPropertyKey_ExpectedFrameRate: 60
            ]
            guard status == noErr, let session = session,
                  VTSessionSetProperties(session, propertyDictionary: properties as CFDictionary) == noErr,
                  VTCompressionSessionPrepareToEncodeFrames(session) == noErr else {
                unavailable = true
                reset()
                return nil
            }
        }
        guard let session = session else { return nil }
        let output = Packet()
        let status = VTCompressionSessionEncodeFrame(session, imageBuffer: buffer,
            presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), duration: .invalid,
            frameProperties: [kVTEncodeFrameOptionKey_ForceKeyFrame: true] as CFDictionary,
            infoFlagsOut: nil) { code, _, sample in
                if code == noErr, let sample = sample { output.bytes = Self.annexB(sample) }
                output.done.signal()
            }
        guard status == noErr, output.done.wait(timeout: .now() + .milliseconds(250)) == .success,
              let bytes = output.bytes else {
            unavailable = true
            reset()
            return nil
        }
        return bytes
    }

    private final class Packet: @unchecked Sendable {
        let done = DispatchSemaphore(value: 0)
        var bytes: Data?
    }

    private static func annexB(_ sample: CMSampleBuffer) -> Data? {
        guard let format = CMSampleBufferGetFormatDescription(sample),
              let block = CMSampleBufferGetDataBuffer(sample) else { return nil }
        let length = CMBlockBufferGetDataLength(block)
        guard length > 4, length < 4_190_000 else { return nil }
        let prefix: [UInt8] = [0,0,0,1]
        var result = Data(capacity: length + 128)
        for index in 0...1 {
            var bytes: UnsafePointer<UInt8>?
            var count = 0
            var header: Int32 = 0
            guard CMVideoFormatDescriptionGetH264ParameterSetAtIndex(format, parameterSetIndex: index,
                parameterSetPointerOut: &bytes, parameterSetSizeOut: &count, parameterSetCountOut: nil,
                nalUnitHeaderLengthOut: &header) == noErr, let bytes = bytes, header == 4 else { return nil }
            result.append(contentsOf: prefix)
            result.append(bytes, count: count)
        }
        var offset = 0
        while offset < length {
            var size: UInt32 = 0
            guard length - offset >= 4,
                  CMBlockBufferCopyDataBytes(block, atOffset: offset, dataLength: 4, destination: &size) == noErr else { return nil }
            offset += 4
            let count = Int(UInt32(bigEndian: size))
            guard count > 0, count <= length - offset else { return nil }
            result.append(contentsOf: prefix)
            let start = result.count
            result.count += count
            let status = result.withUnsafeMutableBytes { ptr in
                CMBlockBufferCopyDataBytes(block, atOffset: offset, dataLength: count,
                    destination: ptr.baseAddress!.advanced(by: start))
            }
            guard status == noErr else { return nil }
            offset += count
        }
        return result
    }
}
