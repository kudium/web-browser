/* eslint-disable react/require-default-props */
import { useRef, useState, useEffect, useId, type ReactNode } from 'react';
import { Switch } from '@radix-ui/themes';
import { ImagePlus, RotateCcw, Trash2, Check, ChevronRight, Monitor } from 'lucide-react';
import { validateVisualAsset, type HookAppearance } from '../../browser/hookVisuals';
import { emptyWorkspaceAppearance, validateWorkspaceAppearance, workspaceThemePreset, workspaceThemePresets, type WorkspaceAppearance } from '../../browser/workspaceAppearance';
import { HooksSettings } from '../View/Settings/HooksSettings';

export function WorkspaceAppearanceEditor({ value, inherited, disabled, children, onChange }: {
  value?: WorkspaceAppearance; inherited?: boolean; disabled?: boolean;
  children?: ReactNode;
  onChange: (value: WorkspaceAppearance | undefined) => void;
}) {
  const current = value || emptyWorkspaceAppearance();
  const frame = current.appearances.find(item => item.target === 'frame');
  const file = useRef<HTMLInputElement>(null);
  const overridesId = useId();
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(current);
  useEffect(() => setDraft(value || emptyWorkspaceAppearance()), [value]);
  const save = (next: WorkspaceAppearance) => {
    try { const validated = validateWorkspaceAppearance(next); setDraft(validated); onChange(validated); setError(''); }
    catch (failure) { setError(String(failure instanceof Error ? failure.message : failure)); }
  };
  const patch = (target: 'frame' | 'panels', values: Partial<HookAppearance>, commit = true) => {
    const old = draft.appearances.find(item => item.target === target);
    const next = { ...draft, appearances: [...draft.appearances.filter(item => item.target !== target), { ...old, ...values, target }] };
    if (commit) save(next); else setDraft(next);
  };
  const loadImage = async (selected?: File) => {
    if (!selected) return;
    try {
      if (selected.size > 262144) throw new Error('Choose a PNG, JPEG or WebP image up to 256 KiB.');
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type)) throw new Error('Choose a PNG, JPEG or WebP image.');
      const asset = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(selected); });
      validateVisualAsset(asset);
      patch('frame', { background: { color: frame?.background?.color || '#263b3a', image: { asset, fit: 'cover', opacity: 0.8 } } });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load image.'); }
    if (file.current) file.current.value = '';
  };
  return <div className="workspace-appearance-editor">
    <div className="workspace-theme-heading">
      <span>Background</span>
      <div className="workspace-theme-actions">
        <button type="button" aria-label="Choose background image" title="Choose image" disabled={disabled} onClick={() => file.current?.click()}><ImagePlus size={15} /></button>
        <button type="button" aria-label="Reset workspace appearance" title="Reset" disabled={disabled} onClick={() => { setError(''); onChange(undefined); }}><RotateCcw size={14} /></button>
      </div>
    </div>
    <div className="workspace-theme-swatches" role="group" aria-label="Background presets">
      {workspaceThemePresets.map(preset => {
        const isDefault = preset.id === 'default';
        const selected = isDefault && inherited ? !value : JSON.stringify(frame?.background) === JSON.stringify(workspaceThemePreset(preset.id).appearances[0]?.background) && (!inherited || !!value);
        const label = isDefault && inherited ? 'Use browser theme' : `${preset.name} background`;
        return <button type="button" key={preset.id} title={isDefault && inherited ? 'Browser theme' : preset.name} aria-label={label} aria-pressed={selected} disabled={disabled} onClick={() => { if (isDefault && inherited) onChange(undefined); else save({ ...current, appearances: workspaceThemePreset(preset.id).appearances }); }} style={{ background: preset.colors.length ? `linear-gradient(135deg,${preset.colors.join(',')})` : 'var(--kudium-frame, var(--gray-5))' }}>
          {selected ? <Check size={13} strokeWidth={2.5} /> : isDefault && inherited ? <Monitor size={12} /> : null}
        </button>;
      })}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => { void loadImage(event.target.files?.[0]); }} />
    </div>
    <details className="workspace-theme-customize"><summary><span>Customize</span><ChevronRight size={14} /></summary>
      <div className="workspace-theme-options">
      {children}
      <div className="workspace-theme-row"><label>Frame</label><input type="color" aria-label="Frame background color" value={draft.appearances.find(item => item.target === 'frame')?.background?.color || '#263b3a'} disabled={disabled} onChange={event => patch('frame', { background: { color: event.target.value } }, false)} onBlur={() => { if (JSON.stringify(draft) !== JSON.stringify(current)) save(draft); }} /></div>
      <div className="workspace-theme-row"><label>Panels</label><input type="color" aria-label="Panel background color" value={draft.appearances.find(item => item.target === 'panels')?.background?.color || '#252525'} disabled={disabled} onChange={event => patch('panels', { background: { color: event.target.value } }, false)} onBlur={() => { if (JSON.stringify(draft) !== JSON.stringify(current)) save(draft); }} /></div>
      {frame?.background?.gradient && <div className="workspace-theme-row"><label>Gradient</label><div className="workspace-gradient-colors">{frame.background.gradient.colors.map((color, index) => <input key={index} type="color" aria-label={`Gradient color ${index + 1}`} value={draft.appearances.find(item => item.target === 'frame')?.background?.gradient?.colors[index] || color} disabled={disabled} onChange={event => { const gradient = draft.appearances.find(item => item.target === 'frame')?.background?.gradient || frame.background!.gradient!; patch('frame', { background: { ...frame.background, gradient: { ...gradient, colors: gradient.colors.map((value, i) => i === index ? event.target.value : value) } } }, false); }} onBlur={() => { if (JSON.stringify(draft) !== JSON.stringify(current)) save(draft); }} />)}</div></div>}
      <div className="workspace-theme-row"><label htmlFor={overridesId}>Allow page styling</label><Switch id={overridesId} size="1" checked={current.allowPageOverrides} disabled={disabled} onCheckedChange={allowPageOverrides => save({ ...current, allowPageOverrides })} /></div>
      </div>
      <HooksSettings workspaceOnly />
      {current.hooks.map(hook => <div className="workspace-theme-row" key={hook.id}><span title={hook.name}>{hook.name}</span><Switch size="1" aria-label={`Enable ${hook.name}`} disabled={disabled} checked={hook.enabled} onCheckedChange={enabled => save({ ...current, hooks: current.hooks.map(item => item.id === hook.id ? { ...item, enabled } : item) })} /><button type="button" aria-label={`Remove ${hook.name}`} disabled={disabled} onClick={() => save({ ...current, hooks: current.hooks.filter(item => item.id !== hook.id) })}><Trash2 size={14} /></button></div>)}
    </details>
    {error && <p role="alert" className="workspace-theme-error">{error}</p>}
  </div>;
}
