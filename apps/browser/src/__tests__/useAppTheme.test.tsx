import { useState } from 'react';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { useAppTheme, useSpaceWebsiteColor, SpaceThemeContext, type ActiveSpaceTheme } from '../utils/spaceTheme';
import { resolveAppTheme, type AppTheme } from '../utils/appTheme';
const space = {
  id: 'work',
  name: 'Work',
  folders: [],
  color: 'iris' as const,
  useWebsiteColors: true,
};
it('Preferences uses its browser theme and receives live website and space changes', async () => {
  window.history.replaceState({}, '', '/?view=settings');
  let changed: (theme: AppTheme | undefined) => void = () => {};
  const inherited = resolveAppTheme(space, '#4285f4');
  const off = jest.fn();
  (window as any).electron = {
    appTheme: {
      get: async () => inherited,
      onChanged: (callback: any) => {
        changed = callback;
        return off;
      },
    },
  };
  const { result, unmount } = renderHook(() =>
    useAppTheme({ ...space, id: 'other-renderer-space' })
  );
  await waitFor(() => expect(result.current).toEqual(inherited));
  const next = resolveAppTheme(
    { ...space, id: 'new-space', frameColor: '#123456' },
    '#ff0000'
  );
  act(() => changed(next));
  expect(result.current).toEqual(next);
  unmount();
  expect(off).toHaveBeenCalled();
});
it('publishes the resolved browser color and ignores a page color from an inactive space', async () => {
  window.history.replaceState({}, '', '/?view=main');
  const publish = jest.fn(async () => undefined);
  (window as any).electron = { appTheme: { publish } };
  const { result, rerender } = renderHook(
    ({ page }) => useAppTheme(space, page),
    { initialProps: { page: { spaceId: 'work', color: '#4285f4' } } }
  );
  expect(result.current.primary).toBe('#4285f4');
  expect(publish).toHaveBeenLastCalledWith(resolveAppTheme(space, '#4285f4'));
  rerender({ page: { spaceId: 'inactive', color: '#ff0000' } });
  expect(result.current.primary).toBe('#5aaca8');
});

it('publishes only the initial default and valid page colors across navigation', () => {
  window.history.replaceState({}, '', '/?view=main');
  const publish = jest.fn(async (_theme: AppTheme) => undefined);
  (window as any).electron = { appTheme: { publish } };
  function Workspace({ sample }: { sample?: string }) {
    const color = useSpaceWebsiteColor(space, sample);
    return <span>{color}</span>;
  }
  function WindowTheme({ sample }: { sample?: string }) {
    const [page, setPage] = useState<ActiveSpaceTheme>();
    const theme = useAppTheme(space, page);
    return (
      <SpaceThemeContext.Provider value={setPage}>
        <output>{theme.primary}</output>
        <Workspace sample={sample} />
      </SpaceThemeContext.Provider>
    );
  }
  const { container, rerender } = render(<WindowTheme />);
  expect(container.querySelector('output')?.textContent).toBe('#5aaca8');
  rerender(<WindowTheme sample="#aa4400" />);
  rerender(<WindowTheme />);
  rerender(<WindowTheme sample="invalid" />);
  expect(container.querySelector('output')?.textContent).toBe('#aa4400');
  rerender(<WindowTheme sample="#2266aa" />);
  expect(publish.mock.calls.map(([theme]) => theme.primary)).toEqual([
    '#5aaca8', '#aa4400', '#2266aa',
  ]);
});

it('keeps website color local to each Space and clears it when disabled', () => {
  type Props = { id: string; enabled: boolean; color?: string };
  const { result, rerender } = renderHook<string | undefined, Props>(
    ({ id, enabled, color }) =>
      useSpaceWebsiteColor({ id, useWebsiteColors: enabled }, color),
    { initialProps: { id: 'work', enabled: true, color: '#123456' } },
  );
  rerender({ id: 'home', enabled: true });
  expect(result.current).toBeUndefined();
  rerender({ id: 'work', enabled: true });
  expect(result.current).toBe('#123456');
  rerender({ id: 'work', enabled: false });
  rerender({ id: 'work', enabled: true });
  expect(result.current).toBeUndefined();
});
