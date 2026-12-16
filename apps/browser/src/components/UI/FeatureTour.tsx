import { useEffect, useRef } from 'react';
import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import { browser } from '../../browser/client';
import { featureTourSteps } from '../../browser/featureTour';
import { defaultShortcuts, displayBinding } from '../../browser/shortcuts';

// The library renders outside the theme, so pass it the live colours.
const themeTokens = ['--color-panel-solid', '--gray-1', '--gray-11', '--gray-12', '--gray-a3', '--gray-a4', '--gray-a5', '--gray-a8', '--accent-9'];

function visibleTarget(targets: string[]) {
  for (const selector of targets)
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      const bounds = element.getBoundingClientRect();
      if (bounds.width && bounds.height && !element.closest('[hidden], [inert]') &&
        bounds.right > 0 && bounds.bottom > 0 && bounds.left < window.innerWidth && bounds.top < window.innerHeight)
        return element;
    }
  return undefined;
}

/** Highlights real controls in place. It never clicks, opens or changes them. */
export function FeatureTour({ onClose, onShowAll }: { onClose: () => void; onShowAll: () => void }) {
  const cover = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onClose, onShowAll });
  callbacks.current = { onClose, onShowAll };
  useEffect(() => {
    let live = true, frame = 0;
    const before = document.activeElement as HTMLElement | null;
    const mac = window.electron?.platform === 'darwin';
    let finish = () => callbacks.current.onClose();
    const tour = driver({
      animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      duration: 220,
      overlayColor: '#000',
      overlayOpacity: 0.5,
      stagePadding: 4,
      stageRadius: 9,
      popoverOffset: 10,
      popoverClass: 'feature-tour-popover',
      disableActiveInteraction: true,
      overlayClickBehavior: 'none',
      showProgress: true,
      progressText: '{{current}} of {{total}}',
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
      closeBtnLabel: 'End tour',
      onDestroyed: () => { if (live) finish(); },
      onPopoverRender: (popover, { driver: current }) => {
        const root = document.querySelector('.radix-themes');
        if (root) {
          const style = getComputedStyle(root);
          themeTokens.forEach(token => popover.wrapper.style.setProperty(token, style.getPropertyValue(token)));
        }
        if (!current.isLastStep()) return;
        const all = document.createElement('button');
        all.type = 'button';
        all.className = 'driver-popover-footer-btn feature-tour-all';
        all.textContent = 'All features';
        all.addEventListener('click', () => { finish = () => callbacks.current.onShowAll(); current.destroy(); });
        popover.footerButtons.prepend(all);
      },
    });
    // Browser shortcuts still work; they end the tour rather than open under it.
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) tour.destroy();
    };
    const start = async () => {
      const saved = await browser.preferences('get').then(value => value.shortcuts).catch(() => undefined);
      if (!live) return;
      const steps = featureTourSteps.flatMap<DriveStep>(step => {
        const element = visibleTarget(step.targets);
        if (!element) return [];
        const binding = step.shortcut && (saved || defaultShortcuts)[step.shortcut]?.[0];
        return [{ element, popover: {
          title: step.title, side: step.side, align: step.align,
          // Only our own text and a validated key name reach this markup.
          description: step.description + (binding ? ` <kbd>${displayBinding(binding, mac).replace(/ \+ /g, mac ? ' ' : '+')}</kbd>` : ''),
        } }];
      });
      if (!steps.length) { callbacks.current.onShowAll(); return; }
      tour.setSteps(steps);
      window.addEventListener('keydown', shortcut, true);
      // Wait for a closing dialog and for web pages to yield to the cover.
      const deadline = performance.now() + 600;
      const ready = () => {
        if (!live) return;
        const pending = document.querySelector('.rt-BaseDialogOverlay') ||
          ['page', 'panel'].some(surface => cover.current?.getAttribute(`data-native-overlay-${surface}`) === 'pending');
        if (pending && performance.now() < deadline) frame = requestAnimationFrame(ready);
        else tour.drive();
      };
      frame = requestAnimationFrame(ready);
    };
    void start();
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', shortcut, true);
      if (tour.isActive()) tour.destroy();
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return <div ref={cover} className="feature-tour-cover" data-native-overlay-content aria-hidden="true" />;
}
