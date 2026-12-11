import { autofillLabels } from '../browser/autofillLabels';

it('describes known login and profile fields without displaying their values', () => {
  expect(autofillLabels(['email', 'password'], 'knowledge')).toBe('Email · Password');
  expect(autofillLabels(['username', 'current-password'], 'login')).toBe('Username · Password');
  expect(autofillLabels(['given-name', 'email', 'tel', 'country-name'], 'profile')).toBe('First name · Email · Phone number +1');
  expect(autofillLabels(['Email', 'email', '', 12], 'profile')).toBe('Email');
  expect(autofillLabels(undefined, 'login')).toBe('Login data');
  expect(autofillLabels(undefined, 'profile')).toBe('Profile data');
});
