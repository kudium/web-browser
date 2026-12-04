import { fireEvent, render } from '@testing-library/react';
import { AppIcon } from '../components/UI/AppIcon/AppIcon';

it('renders decoded logos immediately, including when the logo changes', () => {
  const icon = 'data:image/png;base64,aW1hZ2U=';
  const { container, rerender } = render(<AppIcon icon={icon} title="Website" url="https://example.com" />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe(icon);
  expect(container.querySelector('.app-icon-fallback-mark')).toBeNull();
  const second = 'data:image/png;base64,bmV3';
  rerender(<AppIcon icon={second} title="Website" url="https://example.com" />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe(second);
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('.app-icon-fallback-mark')?.textContent).toBe('E');
});

it('uses the domain fallback without requesting another image service', () => {
  const { container } = render(<AppIcon title="Inbox" url="https://mail.example.com" />);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('.app-icon-fallback-mark')?.textContent).toBe('✉️');
});
