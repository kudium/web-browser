import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { PageStatus } from '../components/UI/PageStatus';
import { pageFailure } from '../browser/pageStatus';
import { BrowserState } from '../browser/contracts';

it('shows compact errors, collapsible diagnostics and working recovery controls', () => {
  const retry = jest.fn();
  const back = jest.fn();
  render(
    <Theme>
      <PageStatus
        state={
          {
            error: 'ERR_NAME_NOT_RESOLVED',
            errorCode: -105,
            canGoBack: true,
          } as BrowserState
        }
        url="https://example.com/private?token=secret"
        retry={retry}
        back={back}
      />
    </Theme>
  );
  expect(screen.getByText('This website can’t be found')).toBeVisible();
  expect(screen.getByText('example.com')).toBeVisible();
  expect(screen.queryByText(/token=secret/)).toBeNull();
  expect(screen.getByText('Details').closest('details')).not.toHaveAttribute(
    'open'
  );
  fireEvent.click(screen.getByText('Try again'));
  expect(retry).toHaveBeenCalled();
  fireEvent.click(screen.getByText('Go back'));
  expect(back).toHaveBeenCalled();
});
it('keeps first loads blank and distinguishes offline, timeout, certificate and crash states', () => {
  render(
    <Theme>
      <PageStatus
        state={{ initialLoading: true } as BrowserState}
        url="https://example.com"
        retry={() => {}}
        back={() => {}}
      />
    </Theme>
  );
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByText('Opening website')).toBeNull();
  expect(pageFailure(-106).title).toBe('You’re offline');
  expect(pageFailure(-118).title).toMatch(/too long/);
  expect(pageFailure(-202).title).toMatch(/isn’t private/);
  expect(pageFailure(-10000).title).toMatch(/stopped responding/);
});
it('makes leaving an insecure page the main choice and continuing explicit', () => {
  const allowInsecure = jest.fn();
  const back = jest.fn();
  render(
    <Theme>
      <PageStatus
        state={{ error: 'x', errorCode: -20001, failedURL: 'http://old.example.com/', canGoBack: true } as BrowserState}
        url="https://example.com"
        retry={jest.fn()}
        back={back}
        allowInsecure={allowInsecure}
      />
    </Theme>
  );
  expect(screen.getByText('old.example.com')).toBeVisible();
  expect(screen.queryByText('Try again')).toBeNull();
  fireEvent.click(screen.getByText('Continue anyway'));
  expect(allowInsecure).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Go back'));
  expect(back).toHaveBeenCalledTimes(1);
});
it('makes going back the main choice for a bad certificate and keeps visiting behind Details', () => {
  const allowInsecure = jest.fn();
  const back = jest.fn();
  render(
    <Theme>
      <PageStatus
        state={{ error: 'net::ERR_CERT_AUTHORITY_INVALID', errorCode: -202, failedURL: 'https://bank.example/', canGoBack: true } as BrowserState}
        url="https://bank.example"
        retry={jest.fn()}
        back={back}
        allowInsecure={allowInsecure}
      />
    </Theme>
  );
  expect(screen.getByText('This connection isn’t private', { selector: 'h1' })).toBeVisible();
  expect(screen.getByText('Visit this website anyway')).not.toBeVisible();
  fireEvent.click(screen.getByText('Details'));
  fireEvent.click(screen.getByText('Visit this website anyway'));
  expect(allowInsecure).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Go back'));
  expect(back).toHaveBeenCalledTimes(1);
});
