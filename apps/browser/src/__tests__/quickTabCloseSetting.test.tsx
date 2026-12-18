import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { QuickTabCloseSetting } from '../components/UI/QuickTabCloseSetting';

beforeAll(() => {
  (global as any).ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
});

const setup = (quickTabsClose: any, quickTabsCloseAfterMinutes = 720) => {
  const onChange = jest.fn();
  const onInvalid = jest.fn();
  render(
    <Theme>
      <QuickTabCloseSetting
        preferences={{ quickTabsClose, quickTabsCloseAfterMinutes }}
        disabled={false}
        onChange={onChange}
        onInvalid={onInvalid}
      />
    </Theme>
  );
  return { onChange, onInvalid };
};

test('hides the hours field unless the time is custom', () => {
  setup('12h');
  expect(screen.queryByLabelText('Hours unused before a quick tab closes')).toBeNull();
});

test('saves a custom time in minutes and rejects out-of-range hours', () => {
  const { onChange, onInvalid } = setup('custom', 180);
  const field = screen.getByLabelText('Hours unused before a quick tab closes') as HTMLInputElement;
  expect(field.value).toBe('3');
  fireEvent.change(field, { target: { value: '48' } });
  fireEvent.blur(field);
  expect(onChange).toHaveBeenCalledWith({ quickTabsCloseAfterMinutes: 48 * 60 });
  fireEvent.change(field, { target: { value: '721' } });
  fireEvent.blur(field);
  expect(onInvalid).toHaveBeenCalledWith('Enter a whole number from 1 to 720 hours.');
  expect(field.value).toBe('3');
});
