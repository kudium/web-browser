import type { ShortcutAction } from './shortcuts';

export type FeatureTourStep = {
  id: string;
  /** First visible match is highlighted; a step without one is skipped. */
  targets: string[];
  title: string;
  description: string;
  side: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  shortcut?: ShortcutAction;
};

/** Short, true statements about controls that are on screen. The tour only points. */
export const featureTourSteps: FeatureTourStep[] = [
  {
    id: 'spaces', targets: ['.space-title-menu'], side: 'bottom', align: 'start',
    title: 'Spaces',
    description: 'Keep work, home and side projects apart. Click the name for everything a space can do.',
  },
  {
    id: 'groups', targets: ['.sidebar-apps .sidebar-app'], side: 'right', align: 'start',
    title: 'Groups have their own sign-ins',
    description: 'Open the same website in two groups to use two accounts at once.',
  },
  {
    id: 'favorites', targets: ['.favorites-grid'], side: 'right', align: 'start',
    title: 'Favorites stay close',
    description: 'Drag a group or tab here to reach it from any space. Widen the sidebar to see names as a list.',
  },
  {
    id: 'search', targets: ['.space-search-trigger'], side: 'bottom', align: 'start',
    title: 'Find any open tab',
    description: 'Type a few letters, then switch between Groups and Tabs to choose what you search.',
    shortcut: 'space-search',
  },
  {
    id: 'address', targets: ['.address-bar'], side: 'bottom', align: 'center',
    title: 'Go anywhere',
    description: 'Start typing a site and it completes itself. Anything else becomes a search.',
    shortcut: 'command',
  },
  {
    id: 'split', targets: ['.horizontal-tabs'], side: 'bottom', align: 'start',
    title: 'Pages side by side',
    description: 'Right-click a tab and choose Open on Right. Up to six pages fit, and each can be dragged or minimized.',
  },
  {
    id: 'notes', targets: ['[aria-label="Toggle Notes sidebar"]'], side: 'bottom', align: 'end',
    title: 'Notes and todos together',
    description: 'Write beside the page you are reading, and turn any line into a task.',
    shortcut: 'notes-sidebar',
  },
  {
    id: 'email', targets: ['[aria-label="Toggle Email sidebar"]'], side: 'bottom', align: 'end',
    title: 'A fresh address for sign-ups',
    description: 'Connect an alias provider to create forwarding addresses without leaving the page.',
    shortcut: 'email-sidebar',
  },
  {
    id: 'developer', targets: ['[aria-label="Toggle Developer sidebar"]'], side: 'bottom', align: 'end',
    title: 'Your project, beside the web',
    description: 'Link a folder to use its files, Git and terminal next to the site you are building.',
    shortcut: 'developer-sidebar',
  },
  {
    id: 'chat', targets: ['[aria-label="Toggle Chat sidebar"]'], side: 'bottom', align: 'end',
    title: 'Ask about the page',
    description: 'Chat can read, explain and act on what you have open. You choose the model and the access.',
  },
  {
    id: 'more', targets: ['[aria-label="Browser options"]'], side: 'bottom', align: 'end',
    title: 'There’s more to find',
    description: 'Replay this tour from here whenever you like.',
  },
];
