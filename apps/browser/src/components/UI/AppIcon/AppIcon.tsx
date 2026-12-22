import { useEffect, useState } from 'react';
import { decodedSiteIcon, siteIconFallback } from '../../../browser/siteIcons';
import { iconSymbols, imageSymbol } from '../iconSymbols';
import { Props } from './types';

export function AppIcon({ icon, title, url, children }: Props) {
  const [loadedIcon, setLoadedIcon] = useState<string>();
  const [failedIcon, setFailedIcon] = useState<string>();
  useEffect(() => {
    if (!icon || imageSymbol(icon) || decodedSiteIcon(icon)) {
      setLoadedIcon(undefined);
      return undefined;
    }
    setLoadedIcon(undefined);
    const image = new Image();
    image.onload = () => setLoadedIcon(icon);
    image.onerror = () => setLoadedIcon(undefined);
    image.src = icon;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [icon]);
  const symbol = imageSymbol(icon);
  const Symbol = symbol && iconSymbols[symbol];
  if (Symbol)
    return (
      <span className="app-icon">
        {children}
        <Symbol size={22} strokeWidth={1.6} aria-hidden="true" />
      </span>
    );
  return (
    <span className="app-icon">
      {children}
      {icon && failedIcon !== icon && (loadedIcon === icon || decodedSiteIcon(icon)) ? (
        <img src={icon} alt={title || ''} onError={() => setFailedIcon(icon)} />
      ) : (
        <span className="app-icon-fallback-mark" aria-hidden="true">
          {siteIconFallback(url, title)}
        </span>
      )}
    </span>
  );
}
