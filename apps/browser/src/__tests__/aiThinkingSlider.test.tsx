import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AIThinkingSlider } from '../components/UI/AIThinkingSlider';

it('shows a context control even when the provider has no thinking levels', async () => {
  const change = jest.fn().mockResolvedValue(undefined);
  render(
    <Theme>
      <AIThinkingSlider
        options={[{ id: 'auto', name: 'Thinking: Auto' }]}
        value="auto"
        disabled={false}
        onChange={jest.fn()}
        contextManagement
        onContextManagementChange={change}
      />
    </Theme>,
  );
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  const control = screen.getByRole('switch', { name: 'Manage context' });
  expect(control).toBeChecked();
  fireEvent.click(control);
  await waitFor(() => expect(change).toHaveBeenCalledWith(false));
});
it('disables context changes while the assistant is busy', () => {
  render(
    <Theme>
      <AIThinkingSlider
        options={[{ id: 'auto', name: 'Thinking: Auto' }]}
        value="auto"
        disabled
        onChange={jest.fn()}
        contextManagement={false}
        onContextManagementChange={jest.fn()}
        contextWindow={8192}
        onContextWindowChange={jest.fn()}
      />
    </Theme>,
  );
  expect(screen.getByRole('switch', { name: 'Manage context' })).toBeDisabled();
  expect(
    screen.getByRole('combobox', { name: 'Context window' }),
  ).toBeDisabled();
});

it('shows Ollama sizes and prevents duplicate changes while saving', async () => {
  let finish!: () => void;
  const change = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <Theme>
      <AIThinkingSlider
        options={[{ id: 'auto', name: 'Thinking: Auto' }]}
        value="auto"
        disabled={false}
        onChange={jest.fn()}
        contextManagement={false}
        onContextManagementChange={jest.fn()}
        contextWindow={32768}
        onContextWindowChange={change}
      />
    </Theme>,
  );
  const size = screen.getByRole('combobox', { name: 'Context window' });
  expect(size).toHaveValue('32768');
  expect(
    screen.getAllByRole('option').map((option) => option.textContent),
  ).toEqual(['Model default', '8K', '16K', '32K', '64K']);
  fireEvent.change(size, { target: { value: '8192' } });
  expect(change).toHaveBeenCalledWith(8192);
  expect(size).toBeDisabled();
  expect(screen.getByRole('switch', { name: 'Manage context' })).toBeDisabled();
  finish();
  await waitFor(() => expect(size).not.toBeDisabled());
});

it('hides size selection for providers without the size callback', () => {
  render(
    <Theme>
      <AIThinkingSlider
        options={[{ id: 'auto', name: 'Thinking: Auto' }]}
        value="auto"
        disabled={false}
        onChange={jest.fn()}
        contextManagement={false}
        onContextManagementChange={jest.fn()}
      />
    </Theme>,
  );
  expect(
    screen.queryByRole('combobox', { name: 'Context window' }),
  ).not.toBeInTheDocument();
});

it('uses a compact thinking selector with only the provider supported choices', async () => {
  const change = jest.fn().mockResolvedValue(undefined);
  render(
    <Theme>
      <AIThinkingSlider
        options={[
          { id: 'auto', name: 'Thinking: Auto' },
          { id: 'off', name: 'Thinking: Off' },
          { id: 'on', name: 'Thinking: On' },
        ]}
        value="off"
        disabled={false}
        onChange={change}
        contextManagement={false}
        onContextManagementChange={jest.fn()}
      />
    </Theme>,
  );
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  const thinking = screen.getByRole('combobox', { name: 'Thinking' });
  expect(thinking).toHaveValue('off');
  fireEvent.change(thinking, { target: { value: 'on' } });
  await waitFor(() => expect(change).toHaveBeenCalledWith('on'));
});


it('defaults rich responses on and saves an explicit opt-out', async () => {
 const change=jest.fn().mockResolvedValue(undefined);
 render(<Theme><AIThinkingSlider options={[]} value="auto" disabled={false} onChange={jest.fn()}
 contextManagement onContextManagementChange={jest.fn()} onRichResponsesChange={change}/></Theme>);
 const toggle=screen.getByRole('switch',{name:'Rich responses'});
 expect(toggle).toBeChecked();fireEvent.click(toggle);
 await waitFor(()=>expect(change).toHaveBeenCalledWith(false));
});
