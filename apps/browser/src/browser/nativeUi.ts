export interface NativeMenuItem {
  id?: string;
  label?: string;
  sublabel?: string;
  enabled?: boolean;
  type?: 'normal' | 'separator' | 'checkbox';
  checked?: boolean;
  role?: 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle' | 'selectAll';
  submenu?: NativeMenuItem[];
}
export interface NativePrompt {
  message: string;
  detail: string;
  confirm: string;
}

/** A confirmation offering a second, less prominent way to continue. */
export interface NativeChoicePrompt extends NativePrompt {
  alternative: string;
}
export type NativeChoice = 'confirm' | 'alternative' | 'cancel';

export interface NativeTooltipRequest {
  id: string;
  label?: string;
  anchor?: { x: number; y: number; width: number; height: number };
  dark?: boolean;
}

export interface NativeShortcutHint {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dark: boolean;
  disabled: boolean;
}
