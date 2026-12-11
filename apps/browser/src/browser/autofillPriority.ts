export interface AutofillPriority {
  website?: boolean;
  related?: boolean;
  currentGroup?: boolean;
  selected?: boolean;
  browserData?: boolean;
}

/** Self-contained for serialization into the isolated page preload. */
export function compareAutofillPriority(a: AutofillPriority, b: AutofillPriority) {
  return (
    Number(!!b.website) - Number(!!a.website) ||
    Number(!!b.related) - Number(!!a.related) ||
    Number(!!b.currentGroup) - Number(!!a.currentGroup) ||
    Number(!!b.selected) - Number(!!a.selected) ||
    Number(!!b.browserData) - Number(!!a.browserData)
  );
}

interface ScopedItem {
  id?: string;
  origin?: string;
  scope?: string;
}

/** Ranking only. Callers retain responsibility for eligibility and authorization. */
export function compareScopedAutofill(
  a: ScopedItem,
  b: ScopedItem,
  context: {
    scope?: string;
    origin?: string;
    selectedId?: string;
    related?: (origin: string) => boolean;
  },
) {
  const priority = (item: ScopedItem): AutofillPriority => ({
    website: !!context.origin && item.origin === context.origin,
    related: !!item.origin && !!context.related?.(item.origin),
    currentGroup: !!context.scope && item.scope === context.scope,
    selected: !!context.selectedId && item.id === context.selectedId,
    browserData: !item.scope,
  });
  return compareAutofillPriority(priority(a), priority(b));
}
