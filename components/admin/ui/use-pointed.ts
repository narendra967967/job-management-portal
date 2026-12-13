import { useState } from "react";

/**
 * The bar or point being looked at in a chart of `count` of them. New dates can
 * bring fewer while the mouse is still where the last chart had one, so a place
 * that's gone counts as nothing instead of crashing the page.
 */
export function usePointed(count: number): [number | null, (i: number | null) => void] {
  const [at, setAt] = useState<number | null>(null);
  return [at !== null && at < count ? at : null, setAt];
}
