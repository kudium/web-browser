// Disposable fixture only. Capture this process's native menus, never the desktop
// or another application's windows. Do not select Passwords or inspect values.
#import <AppKit/AppKit.h>
#include <node_api.h>
#include <string>
#include <initializer_list>

static NSPoint originalCursor;

static bool IsMenu(NSWindow *window) {
  return window.visible &&
      [NSStringFromClass(window.class) localizedCaseInsensitiveContainsString:@"Menu"];
}

static napi_value Capture(napi_env env, napi_callback_info info) {
  size_t argc = 1, length = 0;
  napi_value args[1];
  napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);
  if (argc != 1 || napi_get_value_string_utf8(env, args[0], nullptr, 0, &length) != napi_ok) {
    napi_throw_type_error(env, nullptr, "An evidence filename is required");
    return nullptr;
  }
  std::string filename(length + 1, '\0');
  napi_get_value_string_utf8(env, args[0], filename.data(), filename.size(), &length);
  int count = 0;
  for (NSWindow *window in NSApp.windows) {
    if (!IsMenu(window)) continue;
    NSView *view = window.contentView;
    NSBitmapImageRep *image = [view bitmapImageRepForCachingDisplayInRect:view.bounds];
    [view cacheDisplayInRect:view.bounds toBitmapImageRep:image];
    NSData *png = [image representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    NSString *destination = [[NSString stringWithUTF8String:filename.c_str()]
        stringByAppendingFormat:@"-%d.png", count];
    if (!png || ![png writeToFile:destination atomically:YES]) {
      napi_throw_error(env, nullptr, "Native menu capture failed");
      return nullptr;
    }
    ++count;
  }
  napi_value result;
  napi_create_int32(env, count, &result);
  return result;
}

static napi_value HoverAutoFill(napi_env env, napi_callback_info info) {
  for (NSWindow *window in NSApp.windows) {
    if (!IsMenu(window)) continue;
    // macOS appends AutoFill at the bottom of this fixture's native edit menu.
    // Menu tracking also checks the real cursor position. Warp only into this
    // fixture's own menu window, then post the local event.
    NSPoint point = [window convertPointToScreen:NSMakePoint(window.contentView.bounds.size.width / 2, 20)];
    CGWarpMouseCursorPosition(CGPointMake(point.x, NSMaxY(NSScreen.screens.firstObject.frame) - point.y));
    NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeMouseMoved
        location:NSMakePoint(window.contentView.bounds.size.width / 2, 20)
        modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime
        windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0];
    [NSApp postEvent:event atStart:YES];
    break;
  }
  napi_value result;
  napi_get_undefined(env, &result);
  return result;
}

static napi_value OpenWithKeyboard(napi_env env, napi_callback_info info) {
  for (NSWindow *window in NSApp.windows) {
    if (!IsMenu(window)) continue;
    // End selects the last item, AutoFill. Right opens only its generic submenu.
    for (int index = 0; index < 2; ++index) {
      NSString *characters = index == 0 ? @"\uF72B" : @"\uF703";
      unsigned short key = index == 0 ? 119 : 124;
      for (NSEventType type : {NSEventTypeKeyDown, NSEventTypeKeyUp}) {
        NSEvent *event = [NSEvent keyEventWithType:type location:NSZeroPoint
            modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime
            windowNumber:window.windowNumber context:nil characters:characters
            charactersIgnoringModifiers:characters isARepeat:NO keyCode:key];
        [NSApp postEvent:event atStart:NO];
      }
    }
    break;
  }
  napi_value result;
  napi_get_undefined(env, &result);
  return result;
}

static napi_value Init(napi_env env, napi_value exports) {
  originalCursor = NSEvent.mouseLocation;
  napi_value function;
  napi_create_function(env, "capture", NAPI_AUTO_LENGTH, Capture, nullptr, &function);
  napi_set_named_property(env, exports, "capture", function);
  napi_create_function(env, "hoverAutoFill", NAPI_AUTO_LENGTH, HoverAutoFill, nullptr, &function);
  napi_set_named_property(env, exports, "hoverAutoFill", function);
  napi_create_function(env, "openWithKeyboard", NAPI_AUTO_LENGTH, OpenWithKeyboard, nullptr, &function);
  napi_set_named_property(env, exports, "openWithKeyboard", function);
  napi_create_function(env, "restoreCursor", NAPI_AUTO_LENGTH,
      [](napi_env env, napi_callback_info info) -> napi_value {
        CGWarpMouseCursorPosition(CGPointMake(originalCursor.x, NSMaxY(NSScreen.screens.firstObject.frame) - originalCursor.y));
        napi_value result; napi_get_undefined(env, &result); return result;
      }, nullptr, &function);
  napi_set_named_property(env, exports, "restoreCursor", function);
  return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
