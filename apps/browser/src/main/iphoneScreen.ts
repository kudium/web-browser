/**
 * Live screen for an iPhone on Wi-Fi. USB video needs a cable, and a CoreDevice
 * still takes over a second. The control runner is already on the phone, behind
 * Apple's paired tunnel and a private token, so it sends its screen there too.
 */
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { readIphoneTunnel } from './iphoneConnection';

export const screenRequest = '{"command":"kudiumVideo"}';

export const screenHeader = `
@interface KudiumScreen : NSObject
// Replies with a JPEG on an arbitrary queue, or nil if none could be taken.
+ (void)capture:(void (^_Nonnull)(NSData *_Nullable jpeg))reply;
+ (NSString *_Nullable)foregroundBundle:(int)pid NS_SWIFT_NAME(foregroundBundle(_:));
+ (void)bundleForProcess:(int)pid reply:(void (^_Nonnull)(NSString *_Nullable bundle))reply;
// Replies on an arbitrary queue whether an app on the phone took the link.
+ (void)open:(NSURL *_Nonnull)url reply:(void (^_Nonnull)(BOOL opened))reply;
@end
`;

// XCUIScreen's public call encodes a lossless full-size image. The same
// session accepts a JPEG request. Fall back if a later Xcode drops it.
export const screenCapture = `
#if TARGET_OS_IOS && !TARGET_OS_SIMULATOR
@interface NSObject (KudiumScreenRequest)
+ (id)sharedSession;
- (instancetype)initWithUniformTypeIdentifier:(NSString *)type compressionQuality:(double)quality;
- (instancetype)initWithScreenID:(long long)screen rect:(CGRect)rect encoding:(id)encoding;
- (void)requestScreenshotWithRequest:(id)request withReply:(void (^)(id image, NSError *error))reply;
- (void)requestApplicationSpecifierForPID:(int)pid reply:(void (^)(id app, NSError *error))reply;
- (void)openDefaultApplicationForURL:(NSURL *)url completion:(void (^)(BOOL opened, NSError *error))reply;
@end
#endif

@implementation KudiumScreen
// The public XCUISystem call ends the whole control session when no app
// supports the link. The request beneath it returns an ordinary error.
+ (void)open:(NSURL *)url reply:(void (^)(BOOL))reply {
#if TARGET_OS_IOS && !TARGET_OS_SIMULATOR
  Class sessionClass = NSClassFromString(@"XCTRunnerDaemonSession");
  id session = [sessionClass respondsToSelector:@selector(sharedSession)] ? [sessionClass sharedSession] : nil;
  @try {
    if ([session respondsToSelector:@selector(openDefaultApplicationForURL:completion:)]) {
      [session openDefaultApplicationForURL:url completion:^(BOOL opened, NSError *error) {
        reply(opened && error == nil);
      }];
      return;
    }
  } @catch (NSException *exception) {
  }
#endif
  reply(NO);
}
+ (void)bundleForProcess:(int)pid reply:(void (^)(NSString *))reply {
#if TARGET_OS_IOS && !TARGET_OS_SIMULATOR
  Class sessionClass = NSClassFromString(@"XCTRunnerDaemonSession");
  id session = [sessionClass respondsToSelector:@selector(sharedSession)] ? [sessionClass sharedSession] : nil;
  @try {
    if ([session respondsToSelector:@selector(requestApplicationSpecifierForPID:reply:)]) {
      [session requestApplicationSpecifierForPID:pid reply:^(id app, NSError *error) {
        id bundle = nil;
        @try {
          bundle = [app valueForKey:@"bundleIdentifier"];
        } @catch (NSException *exception) {
        }
        reply([bundle isKindOfClass:NSString.class] ? bundle : nil);
      }];
      return;
    }
  } @catch (NSException *exception) {
  }
#endif
  reply(nil);
}
// appState is synchronous. Only a background target needs this lookup.
// Never wait indefinitely for an XCTest reply during a transition.
+ (NSString *)foregroundBundle:(int)pid {
  dispatch_semaphore_t ready = dispatch_semaphore_create(0);
  __block NSString *found = nil;
  [self bundleForProcess:pid reply:^(NSString *bundle) {
    found = [bundle copy];
    dispatch_semaphore_signal(ready);
  }];
  if (dispatch_semaphore_wait(ready, dispatch_time(DISPATCH_TIME_NOW, 250 * NSEC_PER_MSEC))) return nil;
  return found;
}
+ (void)capture:(void (^)(NSData *))reply {
#if TARGET_OS_IOS && !TARGET_OS_SIMULATOR
  Class encodingClass = NSClassFromString(@"XCTImageEncoding");
  Class requestClass = NSClassFromString(@"XCTScreenshotRequest");
  Class sessionClass = NSClassFromString(@"XCTRunnerDaemonSession");
  id session = [sessionClass respondsToSelector:@selector(sharedSession)] ? [sessionClass sharedSession] : nil;
  @try {
    NSNumber *screen = [XCUIScreen.mainScreen valueForKey:@"displayID"];
    if ([screen isKindOfClass:NSNumber.class] &&
        [session respondsToSelector:@selector(requestScreenshotWithRequest:withReply:)] &&
        [encodingClass instancesRespondToSelector:@selector(initWithUniformTypeIdentifier:compressionQuality:)] &&
        [requestClass instancesRespondToSelector:@selector(initWithScreenID:rect:encoding:)]) {
      id encoding = [[encodingClass alloc] initWithUniformTypeIdentifier:@"public.jpeg" compressionQuality:0.6];
      id request = [[requestClass alloc] initWithScreenID:screen.longLongValue rect:CGRectNull encoding:encoding];
      [session requestScreenshotWithRequest:request withReply:^(id image, NSError *error) {
        id data = [image respondsToSelector:@selector(data)] ? [image valueForKey:@"data"] : nil;
        reply([data isKindOfClass:NSData.class] ? data : nil);
      }];
      return;
    }
    reply(UIImageJPEGRepresentation(XCUIScreen.mainScreen.screenshot.image, 0.6));
  } @catch (NSException *exception) {
    reply(nil);
  }
#else
  reply(nil);
#endif
}
@end
`;

/** Handles an authenticated Kudium request instead of a helper command. */
export const screenRoute = `    #if os(iOS) && !targetEnvironment(simulator)
    if body == KudiumScreenStream.request {
      KudiumScreenStream(connection).start()
      return
    }
    if kudiumControl(body, over: connection) { return }
    #endif
`;

export const screenStream = `
#if os(iOS) && !targetEnvironment(simulator)
import ImageIO

// The Mac answers each frame with one byte. At most two frames are on the way,
// so a slow network lowers the rate instead of building up old pictures.
final class KudiumScreenStream: @unchecked Sendable {
  static let request = Data(#"${screenRequest}"#.utf8)
  private let connection: NWConnection
  private let queue = DispatchQueue(label: "kudium.screen", qos: .userInitiated)
  private var unanswered = 0
  private var capturing = false
  private var stopped = false
  private var failures = 0
  private var last = Data()
  private var sent = 0.0
  private var changed = 0.0

  init(_ connection: NWConnection) { self.connection = connection }

  func start() {
    answers()
    queue.async { self.next() }
  }

  private func answers() {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 64) { data, _, done, error in
      self.queue.async {
        if done || error != nil || data == nil { return self.stop() }
        self.unanswered = max(0, self.unanswered - (data?.count ?? 0))
        self.next()
      }
      if !done && error == nil && data != nil { self.answers() }
    }
  }

  private func stop() {
    stopped = true
    connection.cancel()
  }

  private func next() {
    guard !stopped, !capturing, unanswered < 2 else { return }
    capturing = true
    let start = ProcessInfo.processInfo.systemUptime
    KudiumScreen.capture { image in
      self.queue.async {
        self.capturing = false
        guard !self.stopped else { return }
        let now = ProcessInfo.processInfo.systemUptime
        guard let image else {
          self.failures += 1
          if self.failures > 20 { return self.stop() }
          return self.later(0.1)
        }
        self.failures = 0
        // Repeat a still screen before the Mac takes silence for a stall.
        if image == self.last && now - self.sent < 0.7 {
          return self.later(now - self.changed > 2 ? 0.08 : 0.01)
        }
        if image != self.last { self.changed = now }
        self.last = image
        self.sent = now
        self.send(image, captured: now - start)
        self.next()
      }
    }
  }

  private func later(_ seconds: Double) {
    queue.asyncAfter(deadline: .now() + seconds) { self.next() }
  }

  private func send(_ image: Data, captured: Double) {
    let start = ProcessInfo.processInfo.systemUptime
    guard let source = CGImageSourceCreateWithData(image as CFData, nil),
      let small = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: 1280,
      ] as CFDictionary)
    else { return }
    let jpeg = NSMutableData()
    guard let output = CGImageDestinationCreateWithData(jpeg, "public.jpeg" as CFString, 1, nil) else { return }
    CGImageDestinationAddImage(output, small, [kCGImageDestinationLossyCompressionQuality: 0.72] as CFDictionary)
    guard CGImageDestinationFinalize(output) else { return }
    let encoded = ProcessInfo.processInfo.systemUptime - start
    var packet = Data()
    func add(_ value: UInt32) { withUnsafeBytes(of: value.bigEndian) { packet.append(contentsOf: $0) } }
    add(UInt32(jpeg.length + 24))
    add(UInt32(small.width))
    add(UInt32(small.height))
    packet.append(contentsOf: Array("KDVJ".utf8))
    add(UInt32(min(captured, 9) * 1e6))
    add(UInt32.max)
    add(UInt32(min(encoded, 9) * 1e6))
    // The Mac fills in the time. The two clocks can differ.
    packet.append(contentsOf: [UInt8](repeating: 0, count: 8))
    packet.append(jpeg as Data)
    unanswered += 1
    connection.send(content: packet, completion: .contentProcessed { error in
      if error != nil { self.queue.async { self.stop() } }
    })
  }
}

// The helper cannot change the theme of a physical iPhone, and opens an app
// link only in an app it already knows. XCTest does both on the phone.
private struct KudiumControl: Decodable {
  let command: String
  let url: String?
}

extension RunnerTests {
  func kudiumControl(_ body: Data, over connection: NWConnection) -> Bool {
    guard let request = try? JSONDecoder().decode(KudiumControl.self, from: body),
      ["kudiumAppearance", "kudiumOpen"].contains(request.command)
    else { return false }
    let answer: @Sendable (Bool, String) -> Void = { ok, app in
      let status = ok ? "200 OK" : "409 Conflict"
      let reply = Data("HTTP/1.1 \\(status)\\r\\nContent-Length: \\(app.utf8.count)\\r\\nConnection: close\\r\\n\\r\\n\\(app)".utf8)
      connection.send(content: reply, completion: .contentProcessed { _ in connection.cancel() })
    }
    DispatchQueue.main.async {
      if request.command == "kudiumOpen" {
        guard let url = request.url.flatMap({ URL(string: $0) }) else { return answer(false, "") }
        KudiumScreen.open(url) { opened in
          guard opened else { return answer(false, "") }
          self.kudiumOpened(tries: 12, answer)
        }
        return
      }
      var done = false
      let exception = RunnerObjCExceptionCatcher.catchException({
        let next: XCUIDevice.Appearance = XCUIDevice.shared.appearance == .dark ? .light : .dark
        XCUIDevice.shared.appearance = next
        done = XCUIDevice.shared.appearance == next
      })
      answer(done && exception == nil, "")
    }
    return true
  }

  // Name the app that opened, so later requests read the right one. Both apps
  // are active while iOS moves between them, so wait until one remains.
  private func kudiumOpened(tries: Int, _ answer: @escaping @Sendable (Bool, String) -> Void) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
      if let pid = self.soleOtherActiveApplicationPid(excluding: nil) {
        KudiumScreen.bundle(forProcess: Int32(pid)) { answer(true, $0 ?? "") }
      } else if tries > 0 {
        self.kudiumOpened(tries: tries - 1, answer)
      } else {
        answer(true, "")
      }
    }
  }
}
#endif
`;

// The helper records its running control session here, readable only by this
// user. Use it only when this exact connection started that session.
async function endpoint(serial: string, stateDir: string) {
  const file = path.join(
    os.homedir(),
    '.agent-device/apple-runner/leases',
    serial + '.json',
  );
  try {
    const lease = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    const { deviceId, ownerStateDir, port, runnerToken: token } = lease;
    if (
      deviceId === serial &&
      typeof ownerStateDir === 'string' &&
      path.resolve(ownerStateDir) === path.resolve(stateDir) &&
      Number.isInteger(port) &&
      port > 0 &&
      port < 65536 &&
      typeof token === 'string' &&
      /^[\w-]{16,}$/.test(token)
    )
      return { port: port as number, token };
  } catch {
    /* The control runner has not started yet. */
  }
}

async function request(
  serial: string,
  stateDir: string,
  signal: AbortSignal,
  body: string,
) {
  if (!/^[a-f0-9-]+$/i.test(serial)) return;
  const [runner, host] = await Promise.all([
    endpoint(serial, stateDir),
    readIphoneTunnel(serial, signal),
  ]);
  if (!runner || !host || signal.aborted) return;
  const stream = net.connect({ host, port: runner.port, noDelay: true });
  stream.write(
    [
      'POST /command HTTP/1.1',
      'Host: kudium',
      'Content-Type: application/json',
      'X-Agent-Device-Runner-Token: ' + runner.token,
      'Content-Length: ' + Buffer.byteLength(body),
      '',
      body,
    ].join('\r\n'),
  );
  return stream;
}

/** Runs one manual control on the phone. Sent once and never replayed. A link
 * also returns the bundle identifier of the app that opened, if known. */
export async function iphoneControl(
  serial: string,
  stateDir: string,
  signal: AbortSignal,
  control:
    { command: 'kudiumAppearance' } | { command: 'kudiumOpen'; url: string },
) {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  const stream = await request(
    serial,
    stateDir,
    limit,
    JSON.stringify(control),
  );
  if (!stream) return;
  return new Promise<{ app?: string } | undefined>((resolve) => {
    let reply = '';
    const finish = () => {
      limit.removeEventListener('abort', finish);
      stream.destroy();
      const app = reply.split('\r\n\r\n')[1];
      resolve(
        reply.startsWith('HTTP/1.1 200 ')
          ? { app: /^[\w.-]{3,255}$/.test(app) ? app : undefined }
          : undefined,
      );
    };
    limit.addEventListener('abort', finish, { once: true });
    stream.on('data', (data) => {
      reply += data;
      if (reply.length > 4096) finish();
    });
    stream.once('error', finish);
    stream.once('close', finish);
    if (limit.aborted) finish();
  });
}

export async function iphoneScreen(
  serial: string,
  stateDir: string,
  signal: AbortSignal,
) {
  const stream = await request(serial, stateDir, signal, screenRequest);
  if (!stream) return;
  return {
    stream,
    wireless: true as const,
    received: () => void stream.write('.'),
    close: () => void stream.destroy(),
  };
}
