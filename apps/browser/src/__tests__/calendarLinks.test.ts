import { calendarLinks } from '../main/pageAlertPreload';

test('uses only the matching Calendar occurrence and preserves the account in the event link', () => {
  const id = btoa('sample123 account@example.test').replace(/=+$/, '');
  const message = 'Product review is starting at 1:30pm.';
  const meeting = 'https://meet.google.com/abc-defg-hij';
  history.replaceState({}, '', '/calendar/u/2/r/day');
  document.body.innerHTML = `
    <div data-eventid="other"><span>Other meeting</span><a href="https://example.org/">Other</a></div>
    <div data-eventid="${id}"><span>Product review</span><a href="${meeting}">Meet</a></div>`;
  expect(calendarLinks(message, document)).toEqual([
    meeting, location.origin + '/calendar/u/2/event?eid=' + id,
  ]);
  document.body.insertAdjacentHTML('beforeend', '<div data-eventid="again"><span>Product review</span></div>');
  expect(calendarLinks(message, document)).toEqual([]);
  expect(calendarLinks('Review is starting at 2pm.', document)).toEqual([]);
});
