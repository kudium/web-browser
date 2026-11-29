import { useState } from 'react';
import type { IApp } from '../../types';
import { loginProfileKey } from '../../utils/groups';
import { tabThumbnailIdentity, type TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { TabIcon } from './TabIcon';

export function TabThumbnail({ tab, url, thumbnail }: { tab: IApp; url: string; thumbnail: Thumbnail | undefined }) {
  const [failed, setFailed] = useState<string>();
  const identity = tabThumbnailIdentity(loginProfileKey(tab), url);
  const image = identity && thumbnail?.identity === identity ? thumbnail?.image : undefined;
  return (
    <span className="horizontal-tab-preview" aria-hidden="true" data-captured={!!image && failed !== image || undefined}>
      {image && failed !== image ? (
        <img src={image} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setFailed(image)} />
      ) : (
        <span className="horizontal-tab-preview-placeholder"><TabIcon tab={tab} /></span>
      )}
    </span>
  );
}
