import { renderToStaticMarkup } from 'react-dom/server';
import { parseTabReference } from '../../../packages/browser-reference';

/** Public launch page: no account lookup, redirects, analytics, or automatic app launch. */
export function browserReferencePage(link: string) {
  const reference = parseTabReference(link);
  return '<!DOCTYPE html>' + renderToStaticMarkup(
    <html lang="en"><head><meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="referrer" content="no-referrer" /><title>Open in Kudium Browser</title>
      <style>{`body{margin:0;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#202124;background:#f5f5f7;display:grid;place-items:center;min-height:100vh}main{max-width:420px;padding:32px}h1{font-size:30px;letter-spacing:-.03em;line-height:1.15}p{color:#62656b}a{color:#287e7b}.open{display:inline-block;background:#287e7b;color:white;border-radius:9px;padding:11px 18px;text-decoration:none;font-weight:500}.download{display:block;margin-top:20px;font-size:14px}@media(prefers-color-scheme:dark){body{color:#f5f5f7;background:#1d1d1f}p{color:#aaa}}`}</style>
    </head><body><main><h1>{reference ? 'Open in Kudium Browser.' : 'This reference is unavailable.'}</h1>
      <p>{reference ? `Open the referenced ${reference.tab ? 'tab' : 'group'} on this device. Its saved browser profile is required.` : 'Check the link and try again.'}</p>
      {reference && <a className="open" href={link}>Open in Kudium Browser</a>}
      <a className="download" href="/download">Get Kudium Browser</a>
    </main></body></html>
  );
}
