/** @jest-environment node */
import { captureAutofillPanelTarget } from '../main/passwordManager/panelTarget';

it.each([
  'navigation',
  'same-url reload',
  'group',
  'tab',
  'lock',
  'window',
  'inactive',
  'destroyed',
])(
  'rejects a target changed during authentication or confirmation: %s',
  (change) => {
    const state = {
      url: 'https://example.com/login',
      frame: {},
      scope: 'group:one',
      tabId: 'tab',
      available: true,
      active: true,
      owns: true,
      destroyed: false,
    };
    const page = {
      getURL: () => state.url,
      get mainFrame() {
        return state.frame;
      },
      isDestroyed: () => state.destroyed,
    };
    const assert = captureAutofillPanelTarget(
      page as any,
      { expectedURL: state.url, tabId: 'tab', scope: 'group:one' },
      {
        owns: () => state.owns,
        available: () => state.available,
        active: () => state.active,
        scope: () => state.scope,
        tabId: () => state.tabId,
      },
    );
    expect(assert).not.toThrow();
    if (change === 'navigation') state.url = 'https://example.com/other';
    if (change === 'same-url reload') state.frame = {};
    if (change === 'group') state.scope = 'group:two';
    if (change === 'tab') state.tabId = 'replacement';
    if (change === 'lock') state.available = false;
    if (change === 'window') state.owns = false;
    if (change === 'inactive') state.active = false;
    if (change === 'destroyed') state.destroyed = true;
    expect(assert).toThrow('page or group changed');
  },
);
