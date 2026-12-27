# Devices

Open **Panels → Devices**, use **Command + Option + Shift + P** on macOS, or open
[Devices](kudium://devices). The link only reveals the panel. Pin or float it
with the existing panel controls.

## First connection

1. In **Preferences → Devices**, enable **Connect phones**. Set any AI access you
   do not want to **Deny**. Manual controls work with both assistants denied.
2. Open Devices. The enabled panel automatically looks for connected phones
   and installed virtual devices on this Mac. Use the refresh icon to rescan.
   Expand **Setup help** below the list for connection instructions. It opens
   automatically when discovery finds no devices. Expand **Android phone** or
   **iPhone** for the tools and USB steps specific to your phone.
   Under **Prepare your Mac**,
   follow the download links for any missing tools. Kudium checks Homebrew,
   /usr/local/bin and ~/.local/bin for Node.js 22.12 or newer. Choose **Install
   helper** and confirm the installation. **Check again** refreshes the status.
   For manual installation, expand **Use Terminal**. Choose **Run in Terminal**
   and press Return after reviewing the command, or use **Copy command**.
   Control-C cancels before execution.

   ~~~sh
   npm install --ignore-scripts --save-exact --prefix "$HOME/.kudium/tools" agent-device@0.22.0
   ~~~

3. Select a stopped iOS simulator or Android emulator to **Start** it. Once
   it shows **Running**, select it again to **Open** it. Create missing virtual
   devices in Xcode or Android Studio. No USB pairing or iPhone signing is
   required for virtual devices. Hover over a running virtual device or focus
   it with the keyboard for **Stop**. When several are running, **Stop all virtual
   devices** targets only the listed running virtual devices. Review the
   confirmation before stopping devices used by other apps. Cloud devices
   are outside this local list. Assistants only see running devices and
   cannot start or shut down virtual devices.

   For physical Android devices, install Android SDK Platform Tools and enable USB debugging.
   Unlock the phone and approve your Mac's USB debugging prompt. For iPhone,
   install Xcode, trust your Mac, enable Developer Mode and configure a signed
   XCTest runner for the device. See the [agent-device documentation](https://agent-device.dev/docs/quick-start).
   Screenshots can work even when XCTest controls are unavailable. If Apple
   developer tools are disabled on the Mac, choose **Run in Terminal** under
   **Apple developer tools** and review the Mac-wide change before pressing
   Return. This lets administrators and members of the developer group use
   debugging tools without repeated authentication. Enter your password only
   in Terminal, then choose **Check again**. This is separate from Developer
   Mode on the iPhone. For a dedicated runner, store the Xcode team ID and
   app bundle identifier as `teamId` and `bundleId` in
   `~/.kudium/tools/ios-runner.json`. Disconnect and scan again after changing
   them so the helper starts with the new settings. Launch overrides take priority via
   `AGENT_DEVICE_IOS_TEAM_ID` and `AGENT_DEVICE_IOS_BUNDLE_ID` in Kudium’s launch environment.
4. Select a connected phone or a running virtual device to open it. This opens
   Settings. Release any other automation session controlling that device first.
   Click the device name above the preview to open another phone or start a
   virtual device. Each session keeps its own connection. Click a live thumbnail
   to return to that screen without reopening Settings. The unplug button ends
   the focused connection. Switching to Chat or another panel keeps your
   connections, zoom and captured image. So does covering the window, using
   another Space or app, and minimizing. The preview stops drawing until you
   return. AI continues in the background only where you chose **Always allow**.
   Other requests wait up to a minute for your review in Devices. Choose **Disconnect all devices** in the menu or
   close the panel to end all connections. Neither action shuts down devices.

   The first time you open a simulator or emulator, Kudium automatically
   installs Expo Device Hub 0.29.0 in `~/.kudium/tools/hub` with npm install
   scripts disabled. Existing controls remain available during installation.
   Direct touch starts as soon as Hub connects. If setup fails, Kudium tries
   again on the next connection. You can also choose **Setup help → Set up a
   virtual device → Install now** in advance. Kudium starts a token-protected loopback
   server bound to each selected emulator or simulator. The browser process
   owns the token and socket. The preview still uses the native stream.
   Hover over the control status to check for **Direct touch via Expo Device Hub**.
   Physical phones, landscape simulator input and sessions without Hub use
   the existing device controls.

   **Pause AI requests** leaves manual control available. AI receives instructions
   to wait for you. A direct switch keeps AI paused. Click **Resume AI requests**
   (▶) in the header and tell the assistant to continue.

   On a manual iPhone connection with signing configured, Kudium starts
   preparing XCTest alongside the preview. Keep the phone unlocked and
   check for an automation prompt. Allow Camera access when macOS asks
   to enable the live preview.
   The USB preview uses Apple's video capture framework for the selected
   screen, with no audio or recording. It keeps the newest frame and can
   refresh during gestures. If the video source is ambiguous, permission
   is denied, or delivery stops, Kudium falls back to individual screenshots.
   On macOS, booted iOS simulators stream from Xcode's display surface and
   Android emulators stream changed frames from the SDK's authenticated local
   gRPC endpoint. Kudium requests a private shared-memory surface, copies the
   latest frame into the native encoder and discards superseded updates. If the
   SDK or helper cannot start this path, Kudium retries with the SDK's PNG
   stream. Neither virtual source needs camera permission. Xcode's
   private simulator interfaces can change. If a stream is unavailable or
   fails, Kudium falls back to screenshots. Physical Android devices use
   screenshots. Still capture and AI review use separate images. Hiding
   Devices stops the connection.

The simulator follows Xcode display notifications. The USB video source runs
at the rate macOS supplies. All live sources send binary frames through one
preview path. The renderer keeps only the latest waiting frame during decoding.
The actual update rate depends on the source and screen activity.
For Android taps and swipes without Hub, Kudium verifies the selected helper
session and opens a persistent ADB input channel to that serial. It sends
only numeric coordinates. Text and AI requests still use the device helper.
If the channel is unavailable the helper handles subsequent gestures. A
gesture sent before an error is never repeated. On manual iPhone connections,
runner preparation overlaps video startup. When live video is unavailable,
**Screenshots** uses a separate capture worker so gestures can continue.
If CoreDevice reports a network connection, the picker shows **Wi-Fi** and
the status shows **Wi-Fi**. The control app already running on the
iPhone sends its screen as JPEG frames of up to 1280 pixels. They travel over
Apple's paired, encrypted device tunnel, using the same private token as phone
controls. Nothing is recorded and no other network port is opened. The phone
waits for each picture to arrive before sending more than one ahead, so a slow
network lowers the frame rate instead of adding delay. **Wi-Fi · Stills**
appears until phone controls are ready or if Wi-Fi video is interrupted. A data
cable switches to USB video on the next connection check without ending the
current control session. If the Mac
cannot identify the connection, the picker says **Connected**.
USB discovery retries in the background with a delay of up to 15 seconds
between attempts. Connect by USB and grant Camera access for live video.
Kudium never repeats a denied camera prompt.

Click the activity icon below the physical iPhone name for **Preview
performance**. The popover shows the actual source, frames displayed in the
last second, and the latest timings. A static screen can show a low rate
because duplicate frames are suppressed. Capture age uses the macOS sample
timestamp when available. Transfer includes the native pipe and Electron IPC.
Wi-Fi shows capture and encode times measured on the phone. It omits transfer
because the two clocks can differ.
The paint estimate measures time to the next animation callback. Input round
trip ends at command acknowledgement and excludes the next screen update.
Measurements stay in memory and are unavailable to assistants.

USB starts with JPEG. **Prefer H.264** restarts the preview with a hardware
VideoToolbox encoder and WebCodecs decoder on supported Macs. Each frame
decodes independently so a slow viewer can skip ahead. H.264 can reduce
transfer size but may take longer to encode. Kudium returns to JPEG if either
codec stage is unavailable. Changing this preference affects only the open
panel. With USB JPEG or Wi-Fi video, AI captures use the newest live frame, reduced to 1080
pixels. You still review that exact image unless access is **Always allow**.
H.264 and stalled video use separate stills.

Permission and screenshot reviews float over the device. The preview pauses
and the controls stay in place while you review the request. Scroll within
long requests to inspect the details. With focus in the review, Escape
declines it. Temporary preview errors also float above the device.

Devices remembers the last device you chose to open locally using a hashed
identifier. A unique match moves to the top of the list. You still choose when
to open it. Remembering a device grants no assistant permissions.

Use the cube and plain screen icons at the top of the right-hand controls to switch
between **3D view** and **Flat view**. Flat view removes the frame and fits
the complete screen without cropping or stretching it. Kudium remembers the
style across sessions. The controls scroll separately in short panels.

**More controls** (•••) holds extra manual controls for debugging. It lists only
what the connected device supports: relaunch the current app, rotate, switch
light or dark, shake, volume, lock and unlock, and the Action button. A physical
iPhone cannot be locked or shaken remotely. **Open link** opens a full web or
app link, such as `https://…` or `myapp://…`. Relaunching closes the app first,
so unsaved work in it is lost. AI cannot use this menu.

With iPhone signing configured, Kudium stages a private copy of the pinned
helper under `~/.kudium/tools/`. The first connection may rebuild the runner.
Once the runner is ready, it brings running apps forward itself. Kudium uses the
normal Apple launch for a closed app, or if the app does not come to the front.
Back reads the screen once, asks the phone what would receive the press, then
checks that the navigation bar changed. If unsure, it uses the slower lookup.
When XCTest reports two screens on a portrait iPhone, gesture planning can use
the phone's screen dimensions directly. If UIKit reports one captured
screen, the runner checks the foreground app and orientation again and
addresses the main display directly for scrolling
and planned gestures. Other display configurations retain window resolution.
For up to five seconds, consecutive drags and controlled scrolls can send
the gesture and expected portrait dimensions together. The phone checks its
current window against the plan before sending the event. A size mismatch
rejects the gesture. Delivery errors clear the saved dimensions and never
trigger a replay. Unsupported runner revisions use the original helper.

Click to tap and drag across the live screen to swipe at any zoom level.
At 100% or smaller you can also swipe with the mouse wheel or trackpad.
The touch indicator follows your pointer locally. It confirms the preview received your press.
With direct touch, drags send movement as you move the pointer. On a live USB iPhone with verified tall portrait dimensions, manual vertical
wheel and trackpad events use a short drag that slows before release. It runs
between 24% and 48% of the display height to stay above the usual keyboard.
It can miss a scrollable area that starts farther down. Drag directly in that area
for precise targeting. Other iPhone layouts use directional scrolling.
Additional wheel motion while a gesture is running is dropped to avoid delayed
scrolls. XCTest accepts complete gestures. A sustained vertical drag starts
scrolling in segments while held. The first segment needs 6% of the displayed
screen height and at least 24 pixels of movement. Further segments need
12% and at least 32 pixels. Busy segments are skipped and
release never repeats a sent swipe. Short and horizontal swipes run on release. Use the minus
and plus buttons to zoom from 50% to 300%.
At 100% the whole phone fits the panel. Shift-drag or scroll to pan when enlarged.
Choose **Fit to panel** to reset the view. Zoom changes only the preview and
never changes a saved screenshot. Back is Android-only. Protected screens, unavailable
accessibility data, unsupported system gestures and device signing requirements
can limit control. If a screen cannot be read safely, continue on the phone.

## Type from your Mac

Click an editable field in the live preview. A blue outline means the preview
has Mac keyboard focus. Check that the phone shows the expected insertion
point, then type or paste a single line (up to 1,024 characters per batch).
Return sends the phone’s Enter action, which may submit a form. Escape or
clicking away drops any unsent text. Backspace edits unsent text. To delete text already on the phone,
use its on-screen keyboard. Enter passwords, payment details and verification codes on the phone.

## AI access

Keep Devices open while using chat or an authorized external MCP client.
All regular windows in the same browser instance share Devices. You can keep
your current tab group and leave the device window in the background. Review
requests in the window that owns the connection. Separate app instances,
including development builds, have separate device sessions. While AI works, the same light that marks a web page
surrounds the phone screen. The device also appears with working tabs in the
Active AI list of every window. Select it to open Devices in the window that
owns the connection, or stop it there to pause AI requests.
Each assistant and action defaults to **Ask every time**. Choose **Always allow**
for the assistant and each relevant action to skip prompts. **Deny** takes
priority. Listing phones uses the assistant setting alone. Sharing screenshots
also requires both Screen inspection and Screenshots. External AI applies to
all paired MCP clients. Review images and labels carefully when prompted.
An unanswered request expires after one minute. **Allow once** applies only to
that request. For control inspection, taps or scrolling and swiping, select
the checkbox to allow that specific capability in the named app for this
connection and assistant. Focus changes, pause, takeover, disconnect and preference changes
clear these grants. They never authorize typing, screenshots or another app. Only one assistant can own the phone.
Use **Take over** or interact with the device preview to stop the assistant.
This cancels pending work and pauses new AI requests until **Resume**.
An action already delivered to the device may finish.

An external MCP connection can run one phone request alongside one browser
request. A pending browser review keeps its own operation ID. A device request
cannot claim a tab or replace the browser result. Use separate MCP sessions for
different assistants. The same phone still has one controller at a time.

The assistant can open an installed app, inspect controls, tap, scroll,
enter ordinary text, long press, swipe and drag, go back and go to the Home Screen.
On iPhone, Back presses the visible Back button or swipes from the left edge.
For example, ask it to open a test app, navigate its onboarding screens and
report where it gets stuck.

For typing, choose an editable control in a fresh observation. An unnamed
field appears as **Text editor**. Use its position or index when several
editors are visible. `device_type` replaces up to 1,024 characters of ordinary
single-line text. Handle codes, numeric input and sensitive fields manually.

### Copy text to a device

Choose **More controls → Copy text to device…** and enter up to 10,000
characters of plain text. Choose **Copy**, then paste in the destination app.
Copying replaces the selected device’s clipboard. The operating system may
sync that text to other devices. The device helper must support clipboard
writing. Kudium does not read the old value or submit the text.

**Preferences → Devices → Clipboard writing** controls AI requests separately.
The `device_write_clipboard` tool takes the focused `deviceId` and `text`.
It asks by default. Use it only for ordinary content the user wants copied.
For photos, videos and documents use **Send file…**.

### Send files from the Mac

With a device connected, open **More controls → Send file…**. Choose one
photo, video, audio file, document, text file or ZIP archive up to 64 MiB.
Kudium adds a short random suffix to the filename to keep copies distinct.

- Android phones and emulators receive the file in **Downloads**.
- An iOS simulator receives supported photos and videos in **Photos**.
- For iPhones and other simulator files, use **Files → Browse → iCloud Drive
  → Kudium Transfers**. Enable iCloud Drive on the Mac and device with the same
  Apple Account. All devices on that account can see the copy. An
  `awaiting_sync` receipt confirms only that the Mac copy succeeded. Wait for
  the file to appear in Files before choosing it on the phone.

**Preferences → Devices → File transfers** controls AI transfers separately
from screen interaction. AI copies to iCloud always require review.
`device_send_file` accepts the focused `deviceId` with either a completed
`stage_upload` ID from that session (`uploadId`) or plain `text` for a note.
Omit both to have the user choose a file. The tool cannot browse the Mac or
read phone storage. For an authorized web upload, open the file picker on
the phone and match the returned name before selecting it. If it hasn't
appeared yet, check again without sending another copy. Transferring a file
does not grant permission to publish it.

For AI clients, `list_devices` marks all open sessions with `connected`.
Only the device marked `focused` accepts assistant actions. Ask the user to
select another session before working with it. The focused device's `health`
summarizes the last AI checks for screen state, accessibility, screenshots and
successful interaction since focus changed. Unknown means unchecked or withheld.
Listing devices does not capture the screen.

On a physical iPhone, switching apps by hand can leave the previous app in
the automation session. The signed Kudium runner follows a new app only when
it can verify a single active process and matching foreground app. A screen
read never needs to open that app. During a transition Kudium retries the
read once after 180 ms. If both snapshot and screenshot fail with
`foreground_unconfirmed`, keep the intended app visible and resolve any system
prompt before requesting another snapshot. An `incomplete_screen` means the
accessibility tree was too large to check safely. Neither error alone means
the phone disconnected. Screenshots still require a verified, non-private screen.

Use `device_open_url` with `deviceId` and `deviceUrl` for a non-sensitive
HTTPS or custom app link such as `kuditrust://referral/example`. The phone
chooses the destination. Never include credentials, sign-in links or payment
instructions. `action.status` describes dispatch. Check `observationStatus`
separately. A fresh observation includes the foreground `app`, `snapshotId`,
`expiresOn` and `appChoicePrompt` (detected or unknown). A chooser can be
transient. Verify the destination screen before assuming the app handled the link.
If following the app or reading the screen fails, use `observationError.stage`
and `cause` to diagnose it. Retry only `device_snapshot`.

Use `device_press_key` with `deviceKey` set to `return`, `go` or `search` for
one visible keyboard key. Use `dismiss` for Android keyboard dismissal or a
visible iOS Hide Keyboard key. Missing or ambiguous keys need manual input.
For a single fresh lookup, use `device_run` with one step, for example
`deviceSteps: [{"action":"tap","label":"More"}]`.

When copying a known public web link from a background browser tab, use
`write_clipboard` with the user's permission. Selecting a tab does not guarantee
document focus for the website's clipboard API.

Use `device_run` for up to 12 predictable steps in one call: `tap`,
`long_press`, `type`, `scroll`, `find`, `wait`, `open`, `back` and `home`.
Controls are matched by visible label, with an optional role or index. A label
that matches several controls is refused. Every step uses the same permissions,
reviews and sensitive screen checks as a separate call. The run stops at the
first problem and reports `completedSteps` with the current controls.
Snapshots give each control's position as percent across and down (`at`) and
mark `disabled` and `selected` controls. Disabled controls cannot be tapped.
Use `device_snapshot` to get current references. `device_long_press` takes
one reference. `device_swipe` and `device_drag` take `deviceRef` and
`deviceEndRef` from the same screen. Both gestures move between the centers
of visible controls. The destination must differ from the starting point.
After each interaction, use the returned observation or request a new snapshot
before continuing. With live USB JPEG or Wi-Fi video, Kudium waits up to one second for the
screen to settle before reading it. After bringing a running app forward, it
waits only for the main part of the iOS animation. It reuses the last verified screen for the
next tap or screenshot only while live video shows no visible change. The
phone still checks that the control is reachable before every tap. Automatic observations require **Always allow** for the
assistant, Interaction and Screen inspection. Screenshots remain separate.
If an action completed but its result could not be read, check with the user
before continuing. Never repeat an action just because observation failed.

Use your phone directly for authentication, payments and sensitive information.
Kudium does not share a screen that asks for or shows a password, PIN or code,
asks for card details, or confirms a payment. On other screens the assistant can
read controls such as **Pay**, **Transfer**, **Release payment** and **Sign in**,
including any balance shown, but they are marked `manual` and only you can press
them. Automatic detection of these screens and controls is best effort. Shared content goes
to the requesting assistant. Phone settings are separate from AI-editable
browser configuration. Changing access, closing the panel or closing its window
ends the connection. A missed device scan is checked again before a session ends. Disconnection stops Kudium's helper. It does not revoke
USB trust on the phone.

## Verification

Run the device manager tests and production-style Electron fixture from apps/browser.

~~~sh
node .erb/scripts/build-device-stream.cjs
node_modules/.bin/jest --runInBand --runTestsByPath src/__tests__/devices.test.ts src/__tests__/devicePreview.test.ts src/__tests__/androidInput.test.ts src/__tests__/deviceVideo.test.ts src/__tests__/expoHub.test.ts src/__tests__/usbPreview.test.ts
node .erb/scripts/background-electron.cjs devices-smoke.cjs
~~~

To measure live frames on a nonprivate test screen, start exactly one virtual
device of the requested kind and scroll during the nine-second sample. The
benchmark reports receiver timings without saving images.

~~~sh
node .erb/scripts/background-electron.cjs virtual-stream-smoke.cjs simulator
node .erb/scripts/background-electron.cjs virtual-stream-smoke.cjs emulator
~~~

With permission, use a dedicated test device disconnected from other controllers.
The latency test opens Settings and scrolls in both directions. It reports
milliseconds to the first substantial decoded image change and to command
acknowledgement. These are separate measurements. The Android test compares
the SDK and the direct channel. The wired iPhone test compares a pan with manual trackpad scrolling.
The gestures can travel different distances. Add `--compare` before `--iphone`
for eight rounds of paired gestures in both directions (64 gestures). It
alternates the old directional command and the current controlled path
in one session, reversing their order every round. The pan implementation
is identical in both groups and serves as a control. Times start at bridge
dispatch and exclude pointer travel, renderer painting and display scanout.
The test stops if Settings leaves the foreground. Use the exact emulator name
from Kudium. Add `--startup-only` before the device argument to skip gestures.

~~~sh
node .erb/scripts/background-electron.cjs device-latency-smoke.cjs 'Pixel 4 2'
node .erb/scripts/background-electron.cjs device-latency-smoke.cjs --iphone
node .erb/scripts/background-electron.cjs device-latency-smoke.cjs --compare --iphone
~~~

The devices-smoke fixture measures both USB codecs using moving synthetic
content. Its encode-through-draw timings exclude real phone capture, gesture
dispatch and physical display scanout. It checks main-process authorization and leaves
physical devices untouched. Before release, verify both physical platforms with
a disposable test app. Check discovery, target selection, capture, coordinate
mapping in both orientations, a reviewed tap, revocation during review, unplug
and reconnection. Confirm a second controller cannot act until takeover.
