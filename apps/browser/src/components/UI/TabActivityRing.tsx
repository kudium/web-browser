export type TabActivity = 'loading' | 'ai' | 'attention' | 'unread';

const tabActivityLabel = {
  unread: 'Unread',
  loading: 'Loading page',
  ai: 'AI active on this tab',
  attention: 'AI needs you on this tab',
};

export const activityDescription = (state?: TabActivity) =>
  state && `tab-activity-${state}`;

export function TabActivityDescriptions() {
  return (
    <div hidden>
      {Object.entries(tabActivityLabel).map(([state, text]) => (
        <span id={`tab-activity-${state}`} key={state}>
          {text}
        </span>
      ))}
    </div>
  );
}

// Only animated candidates register. Visibility changes never cause React renders.
const rotationLimit = 24;
const observers = new WeakMap<Document, ReturnType<typeof createObserver>>();

function createObserver(doc: Document) {
  const observed = new Set<Element>();
  // Set insertion order keeps existing rotations stable while scrolling.
  const waiting = new Set<Element>();
  const moving = new Set<Element>();
  const fillSlots = () => {
    if (doc.hidden || moving.size >= rotationLimit) return;
    for (const node of waiting) {
      waiting.delete(node);
      moving.add(node);
      node.setAttribute('data-moving', '');
      if (moving.size === rotationLimit) break;
    }
  };
  const remove = (node: Element) => {
    waiting.delete(node);
    node.removeAttribute('data-visible');
    if (!moving.delete(node)) return false;
    node.removeAttribute('data-moving');
    return true;
  };
  const visibilityChanged = () => {
    if (doc.hidden) {
      for (const node of moving) node.removeAttribute('data-moving');
    } else {
      for (const node of moving) node.setAttribute('data-moving', '');
      fillSlots();
    }
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!observed.has(entry.target)) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.01) {
          if (moving.has(entry.target) || waiting.has(entry.target)) continue;
          // A ring that was already shown statically should not flash when promoted.
          const queued = moving.size + waiting.size >= rotationLimit;
          entry.target.setAttribute('data-visible', queued ? 'queued' : '');
          waiting.add(entry.target);
        } else {
          remove(entry.target);
        }
      }
      fillSlots();
    },
    { threshold: 0.01 },
  );
  doc.addEventListener('visibilitychange', visibilityChanged);
  return (node: Element) => {
    observed.add(node);
    observer.observe(node);
    return () => {
      observer.unobserve(node);
      if (remove(node)) fillSlots();
      observed.delete(node);
      if (!observed.size) {
        observer.disconnect();
        doc.removeEventListener('visibilitychange', visibilityChanged);
        observers.delete(doc);
      }
    };
  };
}

function observeRing(node: HTMLSpanElement | null) {
  if (!node || typeof IntersectionObserver === 'undefined') return undefined;
  const doc = node.ownerDocument;
  let observe = observers.get(doc);
  if (!observe) {
    observe = createObserver(doc);
    observers.set(doc, observe);
  }
  return observe(node);
}

export function TabActivityRing({
  activity,
  onExit,
}: {
  activity: TabActivity;
  onExit?: () => void;
}) {
  return (
    <span
      ref={activity === 'attention' || activity === 'unread' ? undefined : observeRing}
      className="tab-activity-ring"
      data-activity={activity}
      data-ending={onExit ? '' : undefined}
      aria-hidden={onExit ? true : undefined}
      onAnimationEnd={
        onExit &&
        ((event) => {
          if (event.animationName === 'tab-ring-leave') onExit();
        })
      }
      role="img"
      aria-label={tabActivityLabel[activity]}
    />
  );
}
