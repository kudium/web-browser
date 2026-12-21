export interface Reading {
  id: string;
  token: string;
  title: string;
  selection: boolean;
  text: string;
  lang: string;
  error?: string;
  limited?: boolean;
}
export type ReadEvent = Reading | { stop: string };

export function passages(text: string) {
  const parts: string[] = [];
  for (const line of text.split(/\n+/)) {
    let rest = line.trim();
    while (rest) {
      let end = rest.length;
      if (end > 240) {
        const prefix = rest.slice(0, 240);
        const sentence = Array.from(prefix.matchAll(/[.!?。！？]\s+/gu)).pop()
          ?.index;
        end =
          sentence !== undefined && sentence > 40
            ? sentence + 1
            : prefix.lastIndexOf(' ');
        if (end < 1) end = 240;
        if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
      }
      parts.push(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
  }
  return parts;
}
