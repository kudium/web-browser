import { Button as RadixButton, TextField, TextArea as RadixTextArea } from '@radix-ui/themes';
import type { ComponentProps, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

// Native fields preserve the server-rendered forms and existing progressive enhancement.
/** One primary action per view uses `primary`; everything else stays neutral.
 * Radix also marks disabled buttons with `data-disabled`, which our scripts would leave behind
 * when they enable one, so the real `disabled` attribute is the only source of truth. */
export function Button({ primary = false, type, ...props }: ComponentProps<typeof RadixButton> & { primary?: boolean }) {
  return <RadixButton type={props.asChild ? undefined : type || 'submit'} size="3" radius="full" variant={primary ? 'solid' : 'soft'} color={primary ? undefined : 'gray'} {...props} {...{ 'data-disabled': undefined }} />;
}
export function Input({ type, className, ...props }: Omit<ComponentProps<typeof TextField.Root>, "size" | "type"> & Pick<InputHTMLAttributes<HTMLInputElement>, "accept" | "defaultChecked" | "checked"> & { type?: ComponentProps<typeof TextField.Root>["type"] | "checkbox" | "file" | "radio" }) {
  if (type === 'hidden' || type === 'file' || type === 'radio') return <input type={type} className={className} {...props} />;
  if (type === 'checkbox') return <input type="checkbox" className={`ui-checkbox ${className || ''}`} {...props} />;
  return <TextField.Root size="3" type={type} className={className} {...props} />;
}
export function Textarea(props: ComponentProps<typeof RadixTextArea>) {
  return <RadixTextArea size="3" {...props} />;
}
export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <div className="rt-TextFieldRoot rt-r-size-3 rt-variant-surface ui-native-select"><select className={`rt-reset rt-TextFieldInput ${className || ''}`} {...props} /><svg className="ui-select-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></div>;
}

/** Links that switch between views of the same page. Never use underlined tabs. */
export function Segmented({ label, items }: { label: string; items: { href: string; label: string; active: boolean; title?: string }[] }) {
  return <nav className="ui-segmented" aria-label={label}>
    {items.map(item => <a key={item.href} href={item.href} title={item.title} aria-current={item.active ? 'page' : undefined}>{item.label}</a>)}
  </nav>;
}
export function PageHeading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <div className="ui-page-heading">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {children && <div className="ui-page-actions">{children}</div>}
  </div>;
}
/** The label wraps its control, so both the name and the hint are announced with it. */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="ui-field"><span className="ui-field-label">{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
/** A titled white group, as in System Settings. */
export function FormGroup({ title, description, className, children, ...props }: ComponentProps<'fieldset'> & { title: string; description?: string }) {
  return <fieldset className={`ui-group ${className || ''}`} {...props}>
    <legend>{title}</legend>
    {description && <p className="ui-group-description">{description}</p>}
    {children}
  </fieldset>;
}
