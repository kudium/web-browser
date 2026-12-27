import { AutoTidyTabsSetting } from './AutoTidyTabsSetting';
import { AmbientControls } from './AmbientLight';
import { FormTextField } from './FormTextField';
import { useId } from 'react';
import { Button, Switch, Text } from '@radix-ui/themes';
import {
  type SpaceDraft,
  spaceColorNames,
  spacePrimaryColor,
  spaceColorValues,
} from '../../utils/SpaceManager';
import { SpaceIconPicker } from './SpaceIcon';
import { PreferenceHint } from './PreferenceHint';
import { SpaceColorPicker } from './SpaceColorPicker';
import { WorkspaceAppearanceEditor } from './WorkspaceAppearanceEditor';

import {
  gradientPreset,
  solidBackground,
} from '../../browser/workspaceAppearance';
import { spaceGradient } from '../../utils/appTheme';
import { ApplyButton } from './ApplyButton';

export function SpaceSettingsForm({
  value,
  creating,
  browserAppearance,
  onChange,
  onSave,
  onCancel,
  onPreferences,
}: {
  value: SpaceDraft;
  creating: boolean;
  browserAppearance?: SpaceDraft['appearance'];
  onChange: (patch: Partial<SpaceDraft>) => void;
  onSave: (keepOpen: boolean, draft: SpaceDraft) => void;
  onCancel: () => void;
  // eslint-disable-next-line react/require-default-props
  onPreferences?: () => void;
}) {
  const solid = solidBackground(value.appearance);
  const gradient = spaceGradient(value.appearance);
  const preset = value.useWebsiteColors
    ? gradientPreset(value.defaultGradient)
    : undefined;
  const frameLinkId = useId();
  const websiteColorsId = useId();
  return (
    <form
      className="space-settings-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.name.trim()) onSave(false, value);
      }}
    >
      <div className="space-settings-body">
        <span className="space-settings-label">Space name</span>
        <div className="space-settings-identity">
          <SpaceIconPicker
            icon={value.icon || 'layers'}
            image={value.iconImage || ''}
            emoji={value.iconEmoji || ''}
            label="Space icon"
            onChange={onChange}
          />
          <FormTextField
            aria-label="Space name"
            required
            autoFocus
            placeholder="Work, Personal, Projects…"
            value={value.name}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </div>
        <div className="space-settings-appearance">
          <WorkspaceAppearanceEditor
            defaultColor={
              !gradient &&
              !solid && (
                <div className="space-settings-color">
                  <div>
                    <strong>
                      {value.useWebsiteColors
                        ? 'Default color'
                        : 'Primary color'}
                    </strong>
                    <small>
                      {preset?.name ||
                        (value.customColor
                          ? 'Custom color'
                          : spaceColorNames[value.color])}
                    </small>
                  </div>
                  <SpaceColorPicker
                    color={value.color}
                    allowGradients={value.useWebsiteColors}
                    defaultGradient={value.defaultGradient}
                    customColor={value.customColor || ''}
                    label={
                      value.useWebsiteColors
                        ? 'Space default color'
                        : 'Space primary color'
                    }
                    onChange={onChange}
                  />
                </div>
              )
            }
            browserAppearance={browserAppearance}
            value={value.appearance}
            inherited
            onChange={(appearance) => onChange({ appearance })}
          >
            <div className="space-settings-toggle-row">
              <div className="space-settings-toggle-label">
                <Text as="label" htmlFor={websiteColorsId}>
                  Website color
                </Text>
                <PreferenceHint label="Match website color">
                  Keeps the last website color until the focused pane supplies a
                  new one. Starts with{' '}
                  {gradient
                    ? 'the middle of the background gradient'
                    : solid
                      ? 'the solid background color'
                      : 'your default color'}
                  .
                </PreferenceHint>
              </div>
              <Switch
                id={websiteColorsId}
                aria-label="Match website color"
                size="1"
                checked={value.useWebsiteColors === true}
                onCheckedChange={(checked) =>
                  onChange({ useWebsiteColors: checked })
                }
              />
            </div>
            <AmbientControls
              settings={value.ambient}
              onChange={(ambient) => onChange({ ambient })}
            />
            {!value.appearance?.appearances.some(
              (item) => item.target === 'frame' && item.background,
            ) && (
              <div className="space-settings-toggle-row">
                <Text as="label" htmlFor={frameLinkId}>
                  Match primary color
                </Text>
                <Switch
                  id={frameLinkId}
                  aria-label="Use primary color for frame"
                  size="1"
                  checked={!value.frameColor}
                  onCheckedChange={(checked) =>
                    onChange({
                      frameColor: checked
                        ? undefined
                        : spacePrimaryColor(value),
                    })
                  }
                />
              </div>
            )}
            {value.frameColor &&
              !value.appearance?.appearances.some(
                (item) => item.target === 'frame' && item.background,
              ) && (
                <div className="space-settings-color space-settings-frame-color">
                  <strong>Frame color</strong>
                  <SpaceColorPicker
                    color={value.color}
                    customColor={value.frameColor}
                    label="Frame color"
                    onChange={(patch) =>
                      onChange({
                        frameColor:
                          patch.customColor ||
                          spaceColorValues[patch.color || value.color],
                      })
                    }
                  />
                </div>
              )}
          </WorkspaceAppearanceEditor>
        </div>
        <AutoTidyTabsSetting
          checked={value.autoTidyTabs !== false}
          onChange={(autoTidyTabs) => onChange({ autoTidyTabs })}
        />
        {onPreferences && (
          <Button
            type="button"
            variant="ghost"
            color="gray"
            className="space-settings-preferences"
            onClick={onPreferences}
          >
            Workspace settings…
          </Button>
        )}
      </div>
      <div className="space-settings-footer">
        <Button type="button" variant="soft" color="gray" onClick={onCancel}>
          Cancel
        </Button>
        <ApplyButton
          disabled={!value.name.trim()}
          onApply={() => onSave(true, value)}
        />
        <Button type="submit" disabled={!value.name.trim()}>
          {creating ? 'Create space' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
