import '@testing-library/jest-dom';
import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen } from '@testing-library/react';
import { SpaceScopePicker } from '../components/UI/SpaceScopePicker';
import { SpaceGroupSearch } from '../components/UI/SpaceGroupSearch';
import { EMPTY_SPACE_SCOPE, type SpaceScope } from '../utils/spaceScope';
import type { IApp } from '../types';

const groups = [
  { id: 'one', sessionId: 'research', name: 'Docs', sessionName: 'Research' },
  { id: 'two', sessionId: 'inbox', name: 'Inbox' },
] as IApp[];
const collections = [{ id: 'work', name: 'Work' }];
function Fixture({
  bottom = false,
  create = () => {},
}: {
  bottom?: boolean;
  create?: () => void;
}) {
  const [scope, setScope] = useState<SpaceScope>(EMPTY_SPACE_SCOPE);
  const [query, setQuery] = useState<string | null>(null);
  return (
    <Theme>
      <SpaceScopePicker
        bottom={bottom}
        groups={groups}
        collections={collections}
        scope={scope}
        onChange={setScope}
        onCreate={create}
      />
      <SpaceGroupSearch
        name="Personal"
        scopeLabel={scope.groupIds.length ? 'Research' : undefined}
        value={query}
        onChange={setQuery}
      />
      <output>{JSON.stringify(scope)}</output>
    </Theme>
  );
}

test('builds a bounded searchable multi-picker on demand, keeps it open and clears scope separately from search', () => {
  render(<Fixture />);
  expect(screen.queryByRole('option')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Filter groups and collections' }),
  );
  expect(screen.getByRole('listbox')).toHaveAttribute(
    'aria-multiselectable',
    'true',
  );
  fireEvent.click(screen.getByRole('option', { name: 'Research Group' }));
  fireEvent.click(screen.getByRole('option', { name: 'Work Collection' }));
  expect(
    screen.getByRole('option', { name: 'Research Group' }),
  ).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('status')).toHaveTextContent(
    '"groupIds":["research"],"collectionIds":["work"]',
  );
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'Inbox' },
  });
  expect(screen.getAllByRole('option')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
  expect(screen.queryByRole('option')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(
    '"groupIds":[],"collectionIds":[]',
  );
});

test('bottom picker offers creation and closes before opening the existing group editor', () => {
  const create = jest.fn();
  render(<Fixture bottom create={create} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to focus' }));
  fireEvent.click(screen.getByRole('button', { name: 'New group' }));
  expect(create).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('option')).toBeNull();
});
