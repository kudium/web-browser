import { activeAIByTab, updateAIActivities } from '../browser/aiActivities';

it('finishing one controller preserves other external and built-in tabs', () => {
  let activities = updateAIActivities(
    {},
    {
      type: 'activity',
      text: '',
      agentId: 'one',
      agentName: 'Agent One',
      workingTabIds: ['a', 'b'],
      tabId: 'b',
      active: true,
    },
  );
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    agentId: 'two',
    workingTabIds: ['c'],
    tabId: 'c',
    active: true,
  });
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    workingTabIds: ['d'],
    tabId: 'd',
    active: true,
  });
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    agentId: 'one',
    workingTabIds: [],
    active: false,
  });
  expect(Object.keys(activities)).toEqual(['two', 'builtin']);
  expect(activities.two.workingTabIds).toEqual(['c']);
  expect(activities.builtin.activeTabId).toBe('d');
});

it('tracks questions independently and removes only the answered empty controller', () => {
  let activities = updateAIActivities(
    {},
    { type: 'feedback', text: '', agentId: 'one', feedbackId: 'question-one' },
  );
  activities = updateAIActivities(activities, {
    type: 'feedback',
    text: '',
    agentId: 'two',
    feedbackId: 'question-two',
  });
  activities = updateAIActivities(activities, {
    type: 'feedback',
    text: '',
    agentId: 'one',
  });
  expect(Object.keys(activities)).toEqual(['two']);
  expect(activities.two.feedbackId).toBe('question-two');
});

it('clears a reply indicator when its owner finishes or resumes work', () => {
  let activities = updateAIActivities(
    {},
    { type: 'feedback', text: '', agentId: 'one', feedbackId: 'question' },
  );
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    agentId: 'one',
    workingTabIds: ['a'],
    active: false,
    feedbackId: 'question',
  });
  expect(activities.one.feedbackId).toBe('question');
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    agentId: 'one',
    workingTabIds: ['a'],
    active: true,
    tabId: 'a',
  });
  expect(activities.one.feedbackId).toBeUndefined();
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    agentId: 'one',
    workingTabIds: [],
    active: false,
  });
  expect(activities).toEqual({});
});

it('retains the internal conversation identity and excludes external identities', () => {
  let activities = updateAIActivities(
    {},
    {
      type: 'activity',
      text: '',
      conversationId: 'chat-one',
      workingTabIds: ['a', 'b'],
      active: true,
      tabId: 'a',
    },
  );
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    workingTabIds: ['a', 'b'],
    active: true,
    tabId: 'b',
  });
  expect(activities.builtin.conversationId).toBe('chat-one');
  activities = updateAIActivities(activities, {
    type: 'activity',
    text: '',
    agentId: 'external-one',
    conversationId: 'wrong-chat',
    workingTabIds: ['c'],
  });
  expect(activities['external-one'].conversationId).toBeUndefined();
});

it('terminal events clear the correct agent even if an activity clear was missed', () => {
  const one = {
    agentId: 'one',
    agentName: 'One',
    workingTabIds: ['a'],
    activeTabId: 'a',
  };
  const two = {
    agentId: 'two',
    agentName: 'Two',
    workingTabIds: ['b'],
    activeTabId: 'b',
  };
  expect(
    updateAIActivities(
      { one, two },
      { type: 'done', text: '', agentId: 'one', source: 'external' },
    ),
  ).toEqual({ two });
  expect(one.workingTabIds).toEqual(['a']);
});

it('tracks concurrent active targets without animating earlier or paused tabs', () => {
  const one = { agentId:'one', agentName:'One', activeTabId:'b', workingTabIds:['a','b'] };
  const two = { agentId:'two', agentName:'Two', activeTabId:'c', workingTabIds:['c'] };
  const previous = { one, two };
  expect([...activeAIByTab(previous).keys()]).toEqual(['b','c']);
  expect(activeAIByTab({ one, two: { ...two, activeTabId:'b' }, duplicate:one }).get('b')).toBe('AI working: One, Two');
  const waiting = updateAIActivities(previous, {type:'feedback', agentId:'one', text:'', feedbackId:'q'});
  expect([...activeAIByTab(waiting).keys()]).toEqual(['c']);
  const repeated = updateAIActivities(previous, {
    type:'activity', text:'next action', agentId:'two', active:true, tabId:'c', workingTabIds:['c'],
  });
  expect(repeated).toBe(previous);
  const moved = updateAIActivities(previous, {
    type:'activity', text:'', agentId:'one', active:true, tabId:'a', workingTabIds:['a','b'],
  });
  expect([...activeAIByTab(moved).keys()]).toEqual(['a','c']);
});
