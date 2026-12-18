import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { GroupEditor } from '../components/UI/GroupEditor';
import { browser } from '../browser/client';
import { defaultPreferences } from '../browser/preferences';
import {
  defaultAdvanced,
  effectiveWebRTC,
  ProxyPreference,
  validateAdvanced,
} from '../browser/advancedPreferences';
import { applyConnectionEdit } from '../utils/groupConnection';
import { AppManager } from '../utils/AppManager';

jest.mock('../components/UI/GroupAccessGate', () => ({
  GroupAccessGate: ({ children }: any) => children,
}));
jest.mock('../components/UI/IconPicker', () => ({ IconPicker: () => null }));
jest.mock('../components/UI/DeveloperProjectSection', () => ({
  DeveloperProjectSection: () => null,
}));
beforeAll(() => {
  global.ResizeObserver = class {
    observe = jest.fn();

    unobserve = jest.fn();

    disconnect = jest.fn();
  } as any;
});
const socks: ProxyPreference = {
  mode: 'fixed_servers', rules: 'socks5://127.0.0.1:1080', pacURL: '', bypass: '*.corp',
};
const tab = (id: string, sessionProfileId?: string) => ({
  id, sessionId: id, sessionProfileId, sessionName: id, name: id,
  url: 'https://example.com/', icon: '', spaceId: 'default',
});

describe('connection preferences', () => {
  it('keeps WebRTC inside custom proxies only', () => {
    const advanced = { ...defaultAdvanced, profileProxies: { work: socks } };
    expect(effectiveWebRTC(advanced, 'work')).toBe('disable_non_proxied_udp');
    expect(effectiveWebRTC(advanced, 'home')).toBe('default');
    expect(effectiveWebRTC({ ...advanced, proxy: socks }, 'home')).toBe('disable_non_proxied_udp');
    expect(effectiveWebRTC({ ...defaultAdvanced, webrtc: 'default_public_interface_only' }, 'home'))
      .toBe('default_public_interface_only');
  });
  it('changes one login and validates stored choices', () => {
    const start = { ...defaultAdvanced, profileProxies: { home: socks } };
    const next = applyConnectionEdit(start, 'work', { proxy: socks, insecurePages: 'ask' });
    expect(validateAdvanced(next)).toEqual(next);
    expect(next.profileProxies).toEqual({ home: socks, work: socks });
    expect(applyConnectionEdit(next, 'work', { proxy: null, insecurePages: null })).toEqual(start);
    expect(() => validateAdvanced({ ...defaultAdvanced, profileInsecurePages: { work: 'sometimes' } })).toThrow('Invalid insecure page setting');
    const { insecurePages, profileInsecurePages, ...older } = defaultAdvanced;
    expect(validateAdvanced(older)).toMatchObject({ insecurePages: 'upgrade', profileInsecurePages: {} });
  });
});

describe('Group settings connection', () => {
  const setup = async (advanced = defaultAdvanced, tabs = [tab('work'), tab('shared', 'work'), tab('home')]) => {
    const order: string[] = [];
    const preferences = jest.spyOn(browser, 'preferences').mockImplementation(async (action) => {
      if (action === 'update') order.push('preferences');
      return { ...defaultPreferences, advanced };
    });
    jest.spyOn(AppManager, 'getAll').mockReturnValue(tabs as any);
    const save = jest.spyOn(AppManager, 'set').mockImplementation(() => { order.push('tabs'); });
    const check = jest.spyOn(browser, 'preferenceAction');
    const close = jest.fn();
    const view = render(<Theme><GroupEditor item={tabs[0] as any} close={close} /></Theme>);
    fireEvent.click(screen.getByText('Connection'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check IP address' })).toBeEnabled());
    return { order, preferences, save, check, close, view };
  };
  afterEach(() => jest.restoreAllMocks());

  it('saves the connection before tabs, keeps other logins and names who shares it', async () => {
    const { order, preferences, close } = await setup({ ...defaultAdvanced, profileProxies: { work: socks, home: socks } });
    expect(screen.getByText(/Also applies to shared, which shares/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Proxy server'), { target: { value: 'proxy.example:8080' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(order).toEqual(['preferences', 'tabs']);
    expect(preferences).toHaveBeenCalledWith('update', {
      advanced: expect.objectContaining({
        profileProxies: { home: socks, work: { ...socks, rules: 'proxy.example:8080' } },
      }),
    });
  });
  it('does not write preferences when the connection is unchanged', async () => {
    const { order, close } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(order).toEqual(['tabs']);
  });
  it('stops an invalid proxy before anything is saved', async () => {
    const { order } = await setup({ ...defaultAdvanced, profileProxies: { work: socks } });
    fireEvent.change(screen.getByLabelText('Proxy server'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/Enter a proxy server/)).toBeVisible();
    expect(order).toEqual([]);
  });
  it('checks the unsaved connection on request and drops an outdated answer', async () => {
    const { check } = await setup({ ...defaultAdvanced, profileProxies: { work: socks } });
    expect(check).not.toHaveBeenCalled();
    let answer!: (value: any) => void;
    check.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Check IP address' }));
    await waitFor(() => expect(check).toHaveBeenCalledWith('connection-check', undefined, { proxy: socks }));
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Proxy server'), { target: { value: 'other.example:80' } });
    await act(async () => answer({ kind: 'connection', ip: '203.0.113.7', country: 'NL' }));
    expect(screen.queryByText('203.0.113.7')).toBeNull();
    check.mockResolvedValueOnce({ kind: 'connection', ip: '203.0.113.8', country: 'NL' });
    fireEvent.click(screen.getByRole('button', { name: 'Check IP address' }));
    expect(await screen.findByText('203.0.113.8')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Websites see 203.0.113.8 · Netherlands');
    check.mockRejectedValueOnce(new Error("Error invoking remote method 'browser-preference-action': Error: Couldn’t connect."));
    fireEvent.click(screen.getByRole('button', { name: 'Check IP address' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Couldn’t connect\.$/));
  });
});
