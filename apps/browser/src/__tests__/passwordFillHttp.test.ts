/** @jest-environment-options {"url":"http://localhost:8989"} */
import { fillDocument } from '../main/passwordManager/fill';

it('fills the authorized HTTP origin locally without submitting or crossing scheme/port boundaries', () => {
  document.body.innerHTML = '<form><input autocomplete="username"><input type="password"></form>';
  jest.spyOn(HTMLInputElement.prototype, 'getClientRects').mockReturnValue([{}] as any);
  const submit = jest.fn();
  document.querySelector('form')!.addEventListener('submit', submit);
  const item = { id: 'local', origin: 'http://localhost:8989', title: 'Local app', kind: 'login' as const, username: 'fixture', password: 'test-secret', fields: [], allowAI: true };
  expect(fillDocument({ ...item, origin: 'https://localhost:8989' }, true)).toEqual({ filled: 0 });
  expect(fillDocument({ ...item, origin: 'http://localhost:8990' }, true)).toEqual({ filled: 0 });
  expect(fillDocument(item, true)).toEqual({ filled: 2 });
  expect((document.querySelector('input') as HTMLInputElement).value).toBe('fixture');
  expect(submit).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});
