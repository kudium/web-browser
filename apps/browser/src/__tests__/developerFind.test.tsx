import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { DeveloperFileEditor } from '../components/UI/DeveloperFileEditor';
import { requestFocusedDeveloperFind } from '../utils/developerFind';
import { openSearchPanel } from '@codemirror/search';

jest.mock('../utils/appearance', () => ({
  useAppearance: () => ({ appearance: 'light' }),
}));
jest.mock('@codemirror/search', () => ({
  ...jest.requireActual('@codemirror/search'),
  openSearchPanel: jest.fn(),
}));
jest.mock('@uiw/react-codemirror', () => {
  const React = jest.requireActual('react');
  return {
    ...jest.requireActual('@uiw/react-codemirror'),
    __esModule: true,
    default: React.forwardRef(function CodeMirrorFixture(
      _props: unknown,
      ref: unknown,
    ) {
      const container = React.useRef(null);
      React.useImperativeHandle(ref, () => ({
        editor: container.current,
        view: { focus: jest.fn() },
      }));
      return (
        <div ref={container}>
          <div role="textbox" aria-label="Code editor" tabIndex={0} />
        </div>
      );
    }),
  };
});
beforeEach(() => jest.mocked(openSearchPanel).mockClear());
const Editor = () => (
  <DeveloperFileEditor
    name="app.ts"
    value="const value = 1;"
    onChange={() => {}}
    disabled={false}
    actions={[]}
    onError={() => {}}
    wrap={false}
    toggleWrap={() => {}}
  />
);

it('routes native Find and Cmd/Ctrl+F into the focused code editor', () => {
  render(<Editor />);
  const code = screen.getByRole('textbox');
  code.focus();
  expect(requestFocusedDeveloperFind()).toBe(true);
  expect(openSearchPanel).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(code, { key: 'f', metaKey: true });
  fireEvent.keyDown(code, { key: 'f', ctrlKey: true });
  expect(openSearchPanel).toHaveBeenCalledTimes(3);
});

it('leaves page Find available when focus is outside the editor, hidden or unmounted', () => {
  const view = render(
    <>
      <Editor />
      <button type="button">Page</button>
    </>,
  );
  screen.getByRole('button').focus();
  expect(requestFocusedDeveloperFind()).toBe(false);
  const code = screen.getByRole('textbox');
  code.focus();
  code.parentElement!.setAttribute('aria-hidden', 'true');
  expect(requestFocusedDeveloperFind()).toBe(false);
  view.unmount();
  expect(requestFocusedDeveloperFind()).toBe(false);
  expect(openSearchPanel).not.toHaveBeenCalled();
});
