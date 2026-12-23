import { CATEGORIES, type CatalogItem, type CategoryId } from "./catalog.ts";

export type ItemGroup = { id: CategoryId; label: string; items: CatalogItem[] };

/** Items split by category, in the catalog's category order. Empty categories are left out. */
export function groupItems(items: readonly CatalogItem[]): ItemGroup[] {
  return CATEGORIES.map((category) => ({
    id: category.id,
    label: category.label,
    items: items.filter((item) => item.category === category.id),
  })).filter((group) => group.items.length > 0);
}

/**
 * Which section the reader is in while scrolling a list of sections: the last one whose top has reached
 * the top of the view (give or take `slack` pixels). Before the first section it is the first one.
 */
export function activeGroup(
  sections: readonly { id: CategoryId; top: number }[],
  scrollTop: number,
  slack = 8,
): CategoryId | undefined {
  let current: CategoryId | undefined = sections[0]?.id;
  for (const section of sections) {
    if (section.top <= scrollTop + slack) current = section.id;
  }
  return current;
}
