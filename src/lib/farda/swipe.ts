/** A swipe on the bottom bar counts from this distance (px), and only when it is mostly sideways. */
export const SWIPE_MIN_PX = 48;
const SIDEWAYS_RATIO = 1.5;

/**
 * Which tab a horizontal swipe on the bottom bar leads to, or null when it is not a swipe or there is
 * no tab that way. The bar is right to left (the first tab sits at the right edge), so a finger moving
 * left goes to the next tab, the one on the left of the current tab, and a finger moving right goes
 * back. The ends do not wrap around.
 */
export function swipeTarget(index: number, count: number, dx: number, dy: number): number | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * SIDEWAYS_RATIO) return null;
  const next = dx < 0 ? index + 1 : index - 1;
  return next >= 0 && next < count ? next : null;
}
