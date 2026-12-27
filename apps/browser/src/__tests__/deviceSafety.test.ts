/** @jest-environment node */
import { manualControls, privateScreen } from '../main/deviceSafety';
import { phoneControls } from '../main/deviceBridge';

const node = (label: string, type = 'StaticText', more = {}) => ({
  ref: 'e1',
  type,
  label,
  ...more,
});
const keypad = '1234567890'.split('').map((n) => node(n, 'Button'));

it.each([
  ['secure field', [node('', 'SecureTextField')]],
  ['secure flag', [node('Any', 'TextField', { password: true })]],
  ['iPhone passcode', [node('Enter iPhone Passcode')]],
  ['custom PIN pad', [node('Enter your transaction PIN')]],
  ['PIN pad with a short title', [node('Transaction PIN'), ...keypad]],
  ['new password', [node('Create a new password')]],
  ['password label', [node('Password')]],
  ['OTP', [node('Enter the 6-digit code')]],
  ['verification code', [node('Enter email verification code')]],
  ['code in a notification', [node('Your code is 482 913')]],
  ['labelled code', [node('Login code: 482913')]],
  ['code first', [node('482913 is your login code')]],
  ['recovery phrase', [node('Your recovery phrase')]],
  ['code field', [node('', 'TextField', { identifier: 'otp-input' })]],
  ['card field', [node('', 'TextField', { placeholder: 'Card number' })]],
  ['Android field', [node('', 'android.widget.EditText', { text: 'CVV' })]],
  ['payment confirmation', [node('Confirm payment')]],
  ['named confirmation', [node('Confirm appointment payment')]],
  ['payment button', [node('Pay ₦5,000', 'Button')]],
  ['Apple Pay', [node('Double Click to Pay')]],
  ['Face ID prompt', [node('Face ID')]],
])('keeps private: %s', (_name, nodes) => {
  expect(privateScreen(nodes)).toBe(true);
  expect(() => phoneControls(nodes)).toThrow('directly on your phone');
});

it.each([
  ['iPhone Settings', [node('Face ID & Passcode', 'Cell'), node('Wallet')]],
  ['account settings', [node('Transaction PIN'), node('Change password')]],
  ['wallet', [node('Balance ₦12,000'), node('Transfer', 'Button')]],
  ['referral', [node('Enter referral code'), node('Invite and get paid')]],
  ['referral field', [node('', 'TextField', { placeholder: 'Referral code' })]],
  ['shop', [node('Payment protected'), node('Buy now', 'Button')]],
  ['one-time gig', [node('One-time gig')]],
  ['calculator', keypad],
  ['Android text', [node('', 'android.widget.TextView', { text: 'QR code' })]],
])('shares: %s', (_name, nodes) => {
  expect(privateScreen(nodes)).toBe(false);
});

const manual = (label: string, around: string[] = [], more = {}) => {
  const target = node(label, 'Button', more);
  return manualControls([target, ...around.map((t) => node(t))]).has(target);
};
it.each([
  'Pay',
  'Pay now',
  'Transfer',
  'Send Money',
  'Send now',
  'Withdraw funds',
  'Release payment early',
  'Approve & release',
  'Add and pay ₦500',
  'Fund and create',
  'Buy for ₦2,000',
  'Place order',
  'Purchase, ₦500.00',
  'Sign in',
  'Log in',
  '💸 Pay',
])('leaves %s to the user', (label) => {
  expect(manual(label)).toBe(true);
});
it.each([
  'Payment history',
  'Purchase, ₦500.00, Not paid',
  'Send the team to Lagos, ₦1,000.00, Paid',
  'Transactions',
  'Send message',
  'Switch account',
  'Referrals',
  'Copy link',
  'Share',
  'Add to calendar',
  'Profile',
])('allows %s', (label) => {
  expect(manual(label, ['Balance ₦12,000'])).toBe(false);
});
it('is stricter with Send and Confirm where money is shown', () => {
  expect(manual('Send', ['Hello!'])).toBe(false);
  expect(manual('Send', ['Wallet balance'])).toBe(true);
  expect(manual('Confirm', ['₦5,000'])).toBe(true);
});
it('finds an action by identifier or by the text inside a button', () => {
  expect(manual('', [], { identifier: 'withdraw-button' })).toBe(true);
  expect(manual('', [], { identifier: 'payment-history' })).toBe(false);
  const rect = { x: 20, y: 700, width: 360, height: 50 };
  const button = node('', 'Button', { rect });
  const card = node('', 'Button', { rect: { ...rect, y: 200, height: 600 } });
  const text = node('Pay', 'StaticText', {
    rect: { x: 180, y: 715, width: 40, height: 20 },
  });
  const found = manualControls([card, button, text]);
  expect(found.has(button)).toBe(true);
  expect(found.has(card)).toBe(false);
});
