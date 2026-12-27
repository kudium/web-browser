import { useState } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { Check, Monitor, Pipette } from 'lucide-react';
import {
  selectedBackground,
  solidBackground,
  solidColors,
  workspaceThemePreset,
  workspaceThemePresets,
  type WorkspaceAppearance,
} from '../../browser/workspaceAppearance';
import { primaryContrast } from '../../utils/appTheme';

export function BackgroundPresets({
  value,
  inherited,
  disabled,
  onChange,
}: {
  value?: WorkspaceAppearance;
  inherited?: boolean;
  disabled?: boolean;
  onChange: (value: WorkspaceAppearance | undefined) => void;
}) {
  const solid = solidBackground(value);
  const [mode, setMode] = useState(solid ? 'solid' : 'gradient');
  const selected = selectedBackground(value);
  const custom = solid && !solidColors.some((item) => item.color === solid);
  const apply = (preset: WorkspaceAppearance) => {
    if (!value) return onChange(preset);
    onChange({
      ...value,
      appearances: [
        ...value.appearances.filter((item) => item.target !== 'frame'),
        ...preset.appearances,
      ],
    });
  };
  const chooseSolid = (color: string) => {
    const preset = workspaceThemePreset('default');
    preset.appearances = [{ target: 'frame', background: { color } }];
    apply(preset);
  };
  return (
    <div className="background-presets">
      <SegmentedControl.Root
        size="1"
        aria-label="Background type"
        value={mode}
        onValueChange={setMode}
        disabled={disabled}
      >
        <SegmentedControl.Item value="gradient">Gradient</SegmentedControl.Item>
        <SegmentedControl.Item value="solid">Solid color</SegmentedControl.Item>
      </SegmentedControl.Root>
      <div
        className="workspace-theme-swatches"
        role="group"
        aria-label="Background presets"
      >
        <button
          type="button"
          title={inherited ? 'Use browser theme' : 'Default background'}
          aria-label={inherited ? 'Use browser theme' : 'Default background'}
          disabled={disabled}
          aria-pressed={selected?.id === 'default'}
          onClick={() => {
            if (
              inherited &&
              !value?.hooks.length &&
              !value?.allowPageOverrides &&
              !value?.panelMode &&
              !value?.appearances.some((item) => item.target !== 'frame')
            )
              onChange(undefined);
            else apply(workspaceThemePreset('default'));
          }}
        >
          <Monitor size={14} />
        </button>
        {mode === 'gradient' ? (
          <GradientSwatches
            selectedId={selected?.id}
            disabled={disabled}
            label="background"
            onSelect={(id) => apply(workspaceThemePreset(id))}
          />
        ) : (
          <>
            <SolidSwatches
              solid={solid}
              disabled={disabled}
              label="solid background"
              onSelect={chooseSolid}
            />
            <label
              className="background-custom-color"
              title="Custom solid color"
              data-selected={!!custom}
              style={
                custom
                  ? { background: solid, color: primaryContrast(solid) }
                  : undefined
              }
            >
              <Pipette size={14} />
              <input
                type="color"
                aria-label="Custom solid color"
                disabled={disabled}
                value={solid || '#305a63'}
                onChange={(event) => chooseSolid(event.target.value)}
              />
            </label>
          </>
        )}
      </div>
    </div>
  );
}

export function GradientSwatches({
  selectedId,
  disabled,
  label,
  onSelect,
}: {
  selectedId?: string;
  disabled?: boolean;
  label: string;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      {workspaceThemePresets
        .filter((item) => item.colors.length)
        .map(({ id, name, colors }) => (
          <button
            type="button"
            key={id}
            title={name}
            aria-label={name + ' ' + label}
            aria-pressed={selectedId === id}
            disabled={disabled}
            onClick={() => onSelect(id)}
            style={{
              background: 'linear-gradient(135deg,' + colors.join(',') + ')',
            }}
          >
            {selectedId === id && <Check size={14} strokeWidth={2.5} />}
          </button>
        ))}
    </>
  );
}

export function SolidSwatches({
  choices = solidColors,
  solid,
  disabled,
  label,
  onSelect,
}: {
  choices?: typeof solidColors;
  solid?: string;
  disabled?: boolean;
  label: string;
  onSelect: (color: string) => void;
}) {
  return (
    <>
      {' '}
      {choices.map(({ name, color }) => (
        <button
          type="button"
          key={color}
          title={name}
          aria-label={name + ' ' + label}
          aria-pressed={solid === color}
          disabled={disabled}
          onClick={() => onSelect(color)}
          style={{ background: color, color: primaryContrast(color) }}
        >
          {solid === color && <Check size={14} strokeWidth={2.5} />}
        </button>
      ))}
    </>
  );
}
