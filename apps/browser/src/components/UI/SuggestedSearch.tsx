/** The added words carry the weight; what was already typed stays quiet. */
export function SuggestedSearch({ text, typed }: { text: string; typed: string }) {
  const start = typed.trim().toLowerCase();
  const matched = start && text.toLowerCase().startsWith(start) ? start.length : 0;
  return (
    <span className="suggested-search" title={text}>
      {text.slice(0, matched)}
      <b>{text.slice(matched)}</b>
    </span>
  );
}
