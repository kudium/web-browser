import { fireEvent, render } from '@testing-library/react';
import { TabThumbnail } from '../components/UI/TabThumbnail';
import { tabThumbnailIdentity } from '../browser/tabThumbnails';

const tab={id:'a',name:'Fictional website',url:'https://example.com',icon:'',sessionId:'profile'};
const thumbnail={id:'a',identity:tabThumbnailIdentity('profile',tab.url),image:'data:image/jpeg;base64,ZmFrZQ=='};

test('uses a decorative cached image and falls back for missing or mismatched site/profile snapshots', () => {
  const {container,rerender}=render(<TabThumbnail tab={tab} url={tab.url} thumbnail={thumbnail} />);
  const preview=container.querySelector('.horizontal-tab-preview')!;
  expect(preview.getAttribute('aria-hidden')).toBe('true');
  expect(preview.querySelector('img')?.getAttribute('loading')).toBe('lazy');
  rerender(<TabThumbnail tab={tab} url="https://other.test" thumbnail={thumbnail} />);
  expect(container.querySelector('.horizontal-tab-preview-placeholder')).not.toBeNull();
  rerender(<TabThumbnail tab={tab} url="about:blank" thumbnail={{...thumbnail,identity:undefined}} />);
  expect(container.querySelector('.horizontal-tab-preview-placeholder')).not.toBeNull();
  rerender(<TabThumbnail tab={{...tab,sessionId:'other'}} url={tab.url} thumbnail={thumbnail} />);
  expect(container.querySelector('.horizontal-tab-preview-placeholder')).not.toBeNull();
});

test('broken images fall back without preventing a later snapshot from displaying', () => {
  const {container,rerender}=render(<TabThumbnail tab={tab} url={tab.url} thumbnail={thumbnail} />);
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('.horizontal-tab-preview-placeholder')).not.toBeNull();
  rerender(<TabThumbnail tab={tab} url={tab.url} thumbnail={{...thumbnail,image:thumbnail.image+'new'}} />);
  expect(container.querySelector('[data-captured="true"]')).not.toBeNull();
});
