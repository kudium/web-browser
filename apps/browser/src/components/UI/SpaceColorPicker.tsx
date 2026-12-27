import { useId } from 'react';
import { spaceGradient } from '../../utils/appTheme';
import {
  BackgroundPresets,
  GradientSwatches,
  SolidSwatches,
} from './BackgroundPresets';
import {
  gradientPreset,
  solidColors,
  solidBackground,
  backgroundLabel,
  type WorkspaceAppearance,
} from '../../browser/workspaceAppearance';
import { Button, Popover } from '@radix-ui/themes';
import {
  Space,
  SpaceColor,
  spaceColors,
  spaceColorNames,
  spaceColorValues,
} from '../../utils/SpaceManager';

const recommended = spaceColors.map((key) => ({
  name: spaceColorNames[key],
  color: spaceColorValues[key],
}));
const allSolids = [
  ...recommended,
  ...solidColors.map((item) =>
    item.name === 'Amber' ? { ...item, name: 'Deep amber' } : item,
  ),
];

export function SpaceColorPicker({
  color,
  customColor,
  label,
  background,
  allowGradients,
  defaultGradient,
  onChange,
}: {
  color: SpaceColor;
  customColor: string;
  label: string;
  allowGradients?: boolean;
  defaultGradient?: string;
  background?: {
    value?: WorkspaceAppearance;
    onChange: (value?: WorkspaceAppearance) => void;
  };
  onChange: (
    patch: Partial<Pick<Space, 'color' | 'customColor' | 'defaultGradient'>>,
  ) => void;
}) {
  const colorId = useId();
  const gradient = spaceGradient(background?.value);
  const solid = solidBackground(background?.value);
  const preset =
    allowGradients && !solid && !gradient
      ? gradientPreset(defaultGradient)
      : undefined;
  const swatch = gradient?.colors || preset?.colors;
  const clearGradient = preset ? { defaultGradient: undefined } : {};
  return (
    <Popover.Root>
      <Popover.Trigger>
        <Button
          type="button"
          variant="surface"
          color="gray"
          aria-label={label}
          className="space-color-trigger"
          title={
            background
              ? 'Background: ' + backgroundLabel(background.value)
              : preset?.name
          }
        >
          <span
            style={{
              background: swatch
                ? 'linear-gradient(135deg,' + swatch.join(',') + ')'
                : solid || customColor || spaceColorValues[color],
            }}
          />
        </Button>
      </Popover.Trigger>
      <Popover.Content
        style={{
          maxWidth: 'calc(100vw - 24px)',
          maxHeight: 'var(--radix-popover-content-available-height)',
          overflowY: 'auto',
        }}
        width={background || allowGradients ? '340px' : '260px'}
        className="space-picker-popover"
        aria-label={label}
      >
        <div className="space-color-picker" role="group" aria-label={label}>
          {background && (
            <>
              <span>Background · {backgroundLabel(background.value)}</span>
              <BackgroundPresets
                inherited
                value={background.value}
                onChange={background.onChange}
              />
            </>
          )}
          {!solid && !gradient && background && allowGradients && (
            <div className="space-settings-color">
              <strong>Default color</strong>
              <SpaceColorPicker
                color={color}
                customColor={customColor}
                label="Space default color"
                allowGradients
                defaultGradient={defaultGradient}
                onChange={onChange}
              />
            </div>
          )}
          {!solid && !gradient && !(background && allowGradients) && (
            <>
              <div className="space-color-heading">
                <span>
                  {background ? 'Primary color' : 'Recommended colors'}
                </span>
                <label className="space-custom-color" htmlFor={colorId}>
                  Custom
                  <input
                    id={colorId}
                    type="color"
                    aria-label={`Custom ${label}`}
                    value={
                      /^#[0-9a-f]{6}$/i.test(customColor)
                        ? customColor
                        : spaceColorValues[color]
                    }
                    onChange={(event) =>
                      onChange({
                        customColor: event.target.value,
                        ...clearGradient,
                      })
                    }
                  />
                </label>
              </div>
              <div
                className={
                  allowGradients
                    ? 'workspace-theme-swatches default-color-swatches'
                    : 'space-color-options'
                }
              >
                <SolidSwatches
                  choices={allowGradients ? allSolids : recommended}
                  label={'for ' + label}
                  solid={
                    preset ? undefined : customColor || spaceColorValues[color]
                  }
                  onSelect={(hex) => {
                    const key = spaceColors.find(
                      (option) => spaceColorValues[option] === hex,
                    );
                    onChange(
                      key
                        ? {
                            color: key,
                            customColor: undefined,
                            ...clearGradient,
                          }
                        : { customColor: hex, ...clearGradient },
                    );
                  }}
                />
              </div>
              {allowGradients && (
                <>
                  <span>Gradients{preset ? ' · ' + preset.name : ''}</span>
                  <div
                    className="workspace-theme-swatches default-color-swatches"
                    role="group"
                    aria-label="Default gradients"
                  >
                    <GradientSwatches
                      selectedId={preset?.id}
                      label="default gradient"
                      onSelect={(id) => onChange({ defaultGradient: id })}
                    />
                  </div>
                  <small>Used until the first website color arrives.</small>
                </>
              )}
            </>
          )}
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
