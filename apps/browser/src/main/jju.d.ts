declare module 'jju' {
  export function parse(source: string, options?: { mode?: 'json' | 'json5' }): unknown;
  export function tokenize(source: string, options?: { mode?: 'json' | 'json5' }): { raw: string; type: string; stack: (string | number)[]; value?: string }[];
  export function update(
    text: string,
    value: unknown,
    options?: Record<string, unknown>
  ): string;
}
