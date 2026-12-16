# First-launch tour

Kudium introduces its workspace and tools in a five-page, optional tour:

1. **Your workspace:** groups with isolated website sessions, collections and Focus.
2. **Everyday essentials:** Notes, Todos and AI chat.
3. **Built for your workflow:** Developer terminal, custom panels and email aliases.
4. **Work with your AI:** External control and `npx @kudiumbrowser/mcp setup`.
5. **Make yourself at home:** optional default-browser, Dock and login settings.

The tour uses short feature cards with expandable details and an explicit action
for trying a feature. Its local illustrations are representative examples, not
live pages or recordings of a user's data. Back, Continue, page indicators and
arrow keys navigate the tour. Skip tour, Escape and Start browsing finish it.
The body scrolls when necessary; navigation stays visible. Light/dark themes and
reduced motion follow the app/system settings.

## Lifecycle and preferences

`browser/onboarding.ts` owns the feature descriptions and first-launch condition.
`components/UI/BrowserOnboarding.tsx` is loaded on demand. `Main` hosts it in the
shared dialog layer, so it appears on first launch even with tabs already open
and uses the existing native-page overlay handling.

Completion uses the existing JSON preference `setupCompleted`. The marker is
saved before dismissal or a feature action. Concurrent completion requests share
one promise; a failed save keeps the tour open for retry. Normal restarts do not
reopen a completed tour. Private windows do not automatically show it or write
its completion marker.

## Guided highlights

**Browser options → Take a tour** starts short highlights on the real controls:
the space menu, search, tab groups, the address bar, panels and more. The steps
live in `browser/featureTour.ts` and `components/UI/FeatureTour.tsx`, using the
MIT-licensed `driver.js`, loaded on demand. Steps whose control is not on screen
are skipped, shortcuts are the user's saved ones, and a step never changes
anything. Escape or any browser shortcut ends it. The last step's **All features**
opens the card guide above, whose final page has **Show me around** to start the
highlights. They are never shown automatically.

The card guide can be replayed from there. The start page has no floating
shortcuts: nothing covers a website, the blank page has one **Change start page**
button in its layout, and the Kudium page's Customize panel ends with **More in
Preferences…**, shown only when the browser says it can open them. Replay does not reset preferences, change the selected start page or
write an already-completed marker. The start-page preference preview remains a
preview of the selected website/blank page. `BrowserWelcome` can also render the
tour standalone; inside `Main` it is passive so two tours never appear together.

## Actions and access

Feature cards only expand local text. Explicit action buttons finish the tour,
then route through the existing workspace actions, Focus picker, panel selection
or Preferences section. They do not implement another storage or session path.
The terminal action opens Developer so the user can select a project; it never
executes a command. AI model, hook and email/provider setup retain their existing
access checks and user choices.

External control instructions explain enabling the setting and approving the
connector. Copying the npm command only copies text; onboarding neither runs it
nor enables External control. Authentication remains outside the project.

System setup information loads only on the final page. Each OS action requires
its own click; unavailable actions are disabled while finishing remains possible.
Showing Finder is labelled **Show again**, not treated as proof the app is pinned
to the Dock. Async results are ignored after leaving/unmounting their view.

## Verification

Focused regression tests cover completion, retries, replay, private/start-page
behavior, lazy OS setup, command copying and existing action routing:

```sh
cd apps/browser
./node_modules/.bin/jest --runInBand src/__tests__/browserOnboarding.test.tsx src/__tests__/browserWelcome.test.tsx src/__tests__/onboardingActions.test.ts src/__tests__/browserOptionsMenu.test.tsx
```

`node apps/browser/.erb/scripts/run-onboarding.cjs` bundles the real component and
app/theme CSS into a disposable Electron fixture. It mocks all browser operations
and uses a temporary profile. It checks five pages at three window sizes in both
themes for horizontal overflow, dialog bounds and visible navigation. Screenshots,
layout results and a native log are retained under `apps/browser/release/local-onboarding-*`.
This layout fixture does not replace testing a signed first-install build.
