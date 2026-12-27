import { useEffect, useId, useRef, type CSSProperties } from 'react';
import { Checkbox, Slider, Switch, Text } from '@radix-ui/themes';
import { ambientDefaults, maxPanelTint, type AmbientSettings } from '../../browser/ambient';
import { forEachPanelSurface } from './SidebarPanelHost';
import { PreferenceHint } from './PreferenceHint';

// Radix Themes forwards aria-label to the wrapper, not the focusable thumb.
function nameSlider(root: HTMLSpanElement | null) {
  root
    ?.querySelector('[role="slider"]')
    ?.setAttribute('aria-label', 'Ambient intensity');
}

export function AmbientControls({
  settings,
  onChange,
}: {
  settings?: AmbientSettings;
  onChange: (value?: AmbientSettings) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="space-settings-toggle-row">
        <div className="space-settings-toggle-label">
          <Text as="label" htmlFor={id}>
            3D ambient
          </Text>
          <PreferenceHint label="3D ambient">
            Tint the browser with colors from visible videos, images and
            canvases in the focused tab. Page hooks can read these colors and
            brightness. Private windows are excluded.
          </PreferenceHint>
        </div>
        <Switch
          size="1"
          id={id}
          checked={!!settings}
          onCheckedChange={(on) => onChange(on ? ambientDefaults : undefined)}
        />
      </div>
      {settings && (
        <div className="ambient-options">
          <div className="ambient-strength">
            <span>Intensity</span>
            <Slider
              size="1"
              ref={nameSlider}
              value={[settings.intensity]}
              step={5}
              onValueChange={([intensity]) =>
                onChange({ ...settings, intensity })
              }
            />
            <output>{settings.intensity}%</output>
          </div>
          <label>
            <Checkbox
              size="1"
              checked={settings.smooth}
              onCheckedChange={(on) =>
                onChange({ ...settings, smooth: on === true })
              }
            />
            Smooth transitions
          </label>
          <div className="ambient-targets">
            {(['frame', 'sidebar', 'toolbar'] as const).map((key) => (
              <label key={key}>
                <Checkbox
                  size="1"
                  checked={settings[key]}
                  onCheckedChange={(on) =>
                    onChange({ ...settings, [key]: on === true })
                  }
                />
                {key[0].toUpperCase() + key.slice(1)}
              </label>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// Reuse the focused page's samples without triggering React renders.
export function AmbientLight({
  settings,
  matchPanels = false,
}: {
  settings: AmbientSettings;
  matchPanels?: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = layer.current;
    const parent = node?.parentElement;
    if (!node || !parent) return undefined;
    const sidebar = parent.querySelector('.workspace-sidebar');
    const toolbar = parent.querySelector('.browser-chrome');
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const size = entry.borderBoxSize[0];
        if (entry.target === sidebar)
          node.style.setProperty('--ambient-inset', size.inlineSize + 'px');
        if (entry.target === toolbar)
          node.style.setProperty('--ambient-top', size.blockSize + 'px');
      }
    });
    if (sidebar) observer.observe(sidebar);
    if (toolbar) observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const tintPanels =
      matchPanels &&
      settings.frame &&
      settings.intensity > 0 &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const unsubscribe = window.electron?.appTheme?.onAmbient?.((sample) => {
      const node = layer.current;
      if (!node) return;
      for (const zone of ['left', 'center', 'right'] as const)
        node.style.setProperty(
          '--ambient-' + zone,
          sample?.[zone] ?? 'transparent',
        );
      if (tintPanels) {
        const tint = sample
          ? `color-mix(in srgb,${sample.right} ${settings.intensity * maxPanelTint}%,transparent)`
          : 'transparent';
        forEachPanelSurface((panel) => {
          panel.toggleAttribute('data-smooth-tint', settings.smooth);
          panel.style.setProperty('--panel-tint', tint);
        });
      }
    });
    return () => {
      unsubscribe?.();
      if (tintPanels)
        forEachPanelSurface((panel) => {
          panel.removeAttribute('data-smooth-tint');
          panel.style.removeProperty('--panel-tint');
        });
    };
  }, [matchPanels, settings.frame, settings.intensity, settings.smooth]);
  return (
    <div
      ref={layer}
      className="ambient-light"
      aria-hidden="true"
      data-smooth={settings.smooth}
      style={
        { '--ambient-strength': settings.intensity / 100 } as CSSProperties
      }
    >
      {settings.sidebar && <div className="ambient-sidebar" />}
      {settings.toolbar && <div className="ambient-toolbar" />}
      {settings.frame && (
        <>
          <div className="ambient-edge" />
          <div className="ambient-base" />
        </>
      )}
    </div>
  );
}
