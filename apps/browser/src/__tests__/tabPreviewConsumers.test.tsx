import { act, render } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { browser } from '../browser/client';
import { tabThumbnailIdentity, type TabThumbnailUpdate } from '../browser/tabThumbnails';
import { TabThumbnail } from '../components/UI/TabThumbnail';
import { TabSwitcher } from '../components/UI/TabSwitcher';
import { useTabThumbnails } from '../utils/hooks/useTabThumbnails';

jest.mock('../browser/client', () => ({ browser: { onTabThumbnails: jest.fn() } }));
const tab = { id:'a', name:'Fixture', url:'https://example.test', sessionId:'profile', icon:'' };
const frame = { id:tab.id, identity:tabThumbnailIdentity(tab.sessionId,tab.url), image:'data:image/jpeg;base64,ZmFrZQ==' };

test('horizontal cards and recent tabs share one subscription, updates and evictions', () => {
  let update!: (value: TabThumbnailUpdate) => void;
  const stop = jest.fn();
  (browser.onTabThumbnails as jest.Mock).mockImplementation(callback => { update=callback; return stop; });
  function Consumers({ horizontal }: {horizontal:boolean}) {
    const thumbnails=useTabThumbnails();
    return <Theme>
      {horizontal && <TabThumbnail tab={tab} url={tab.url} thumbnail={thumbnails[tab.id]} />}
      <TabSwitcher tabs={[tab]} selectedId={tab.id} thumbnails={thumbnails} states={{}} onSelect={()=>{}} onHighlight={jest.fn()} onCancel={()=>{}} />
    </Theme>;
  }
  const view=render(<Consumers horizontal />);
  act(()=>update({updates:[frame]}));
  expect(document.querySelectorAll('[data-captured="true"]')).toHaveLength(2);
  view.rerender(<Consumers horizontal={false} />);
  expect(browser.onTabThumbnails).toHaveBeenCalledTimes(1);
  expect(stop).not.toHaveBeenCalled();
  expect(document.querySelectorAll('[data-captured="true"]')).toHaveLength(1);
  act(()=>update({updates:[{id:tab.id}]}));
  expect(document.querySelectorAll('[data-captured="true"]')).toHaveLength(0);
  act(()=>update({updates:[frame]}));
  act(()=>update({reset:true,updates:[]}));
  expect(document.querySelectorAll('[data-captured="true"]')).toHaveLength(0);
  act(()=>update({updates:[{...frame,identity:tabThumbnailIdentity('other-profile',tab.url)}]}));
  expect(document.querySelectorAll('[data-captured="true"]')).toHaveLength(0);
  view.unmount();
  expect(stop).toHaveBeenCalledTimes(1);
  act(()=>update({updates:[frame]}));
});

test('recent-tab cards reject a cached image after the live URL changes origin', () => {
  const view=render(<Theme><TabSwitcher tabs={[tab]} selectedId={tab.id} thumbnails={{[tab.id]:frame}} states={{}} onSelect={()=>{}} onHighlight={jest.fn()} onCancel={()=>{}} /></Theme>);
  expect(document.querySelector('[data-captured="true"]')).not.toBeNull();
  view.rerender(<Theme><TabSwitcher tabs={[tab]} selectedId={tab.id} thumbnails={{[tab.id]:frame}} states={{[tab.id]:{url:'https://other.test'} as any}} onSelect={()=>{}} onHighlight={jest.fn()} onCancel={()=>{}} /></Theme>);
  expect(document.querySelector('[data-captured="true"]')).toBeNull();
});
