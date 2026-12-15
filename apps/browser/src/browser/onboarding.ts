import type { BrowserPreferences } from './preferences';

export function shouldShowOnboarding(
  preferences: Pick<BrowserPreferences, 'setupCompleted'>,
  privateMode = false,
) {
  return !privateMode && preferences.setupCompleted === false;
}

export type OnboardingAction =
  | 'group'
  | 'collection'
  | 'focus'
  | 'note'
  | 'todo'
  | 'chat'
  | 'terminal'
  | 'panels'
  | 'email'
  | 'external';
export const EXTERNAL_AI_SETUP_COMMAND = 'npx @kudiumbrowser/mcp setup';

export const onboardingFeatures = {
  group: {
    title: 'Groups with their own sessions',
    caption: 'Keep work and personal logins apart.',
    detail:
      'Each tab group has its own cookies and website login state. Use different accounts on the same website, with related tabs together.',
    action: 'Create a group',
  },
  collection: {
    title: 'Collections',
    caption: 'A home for related groups.',
    detail:
      'Collect groups by project, client or interest. Drag groups into a collection while keeping their sessions separate.',
    action: 'Create a collection',
  },
  focus: {
    title: 'Focus mode',
    caption: 'See only what matters right now.',
    detail:
      'Choose Focus in a group or collection context menu, or use the target button in space search. Add more groups whenever you need them; Exit focus brings everything back.',
    action: 'Choose groups to focus',
  },
  note: {
    title: 'Notes',
    caption: 'Catch an idea before it gets away.',
    detail:
      'Write formatted notes alongside the webpage. Keep them with a group or in your shared collection, without leaving the browser.',
    action: 'Write a note',
  },
  todo: {
    title: 'Todos',
    caption: 'A little more clarity for your day.',
    detail:
      'Create a checklist, schedule a task and bring it into Today. Shift+Enter adds a new line; Alt+Enter opens the task formatting editor.',
    action: 'Create a todo list',
  },
  chat: {
    title: 'AI chat',
    caption: 'Think and work alongside your page.',
    detail:
      'Ask about the page, explore an idea or work through a task. Choose your AI model in Preferences; review and access controls remain yours.',
    action: 'Start a chat',
  },
  terminal: {
    title: 'A built-in terminal',
    caption: 'Your project, right beside the web.',
    detail:
      'Open Developer and link a local project folder to access its files and terminal. You choose the folder and the commands you run.',
    action: 'Open Developer',
  },
  panels: {
    title: 'Custom panels',
    caption: 'Make room for your own tools.',
    detail:
      'Hooks can add dashboards, media tools and sidebar widgets. Keep panels together, resize them, or move each one into its own window.',
    action: 'Explore hooks',
  },
  email: {
    title: 'Email aliases',
    caption: 'A fresh address for a new sign-up.',
    detail:
      'Connect an alias provider in Email to create forwarding addresses. You can also connect an inbox for verification messages. Provider accounts are optional.',
    action: 'Open Email',
  },
} satisfies Record<
  Exclude<OnboardingAction, 'external'>,
  { title: string; caption: string; detail: string; action: string }
>;

export const onboardingSteps = [
  {
    id: 'workspace',
    label: 'Your workspace',
    title: 'A place for everything.',
    description:
      'Keep projects together, accounts separate and your attention on what matters.',
    features: ['group', 'collection', 'focus'],
  },
  {
    id: 'everyday',
    label: 'Everyday essentials',
    title: 'Ideas become action.',
    description:
      'Keep your thoughts, plans and conversations beside the page that inspired them.',
    features: ['note', 'todo', 'chat'],
  },
  {
    id: 'tools',
    label: 'Built for your workflow',
    title: 'Your browser. Your tools.',
    description:
      'Build projects, add your own panels and manage email without leaving your workspace.',
    features: ['terminal', 'panels', 'email'],
  },
  {
    id: 'external',
    label: 'Work with your AI',
    title: 'Bring your own assistant.',
    description:
      'Let your preferred AI work with your tabs and tools. You stay in control.',
    features: [],
  },
  {
    id: 'setup',
    label: 'Make yourself at home',
    title: 'Ready when you are.',
    description:
      'Make Kudium part of your day. These settings are optional and can be changed anytime.',
    features: [],
  },
] as const;
