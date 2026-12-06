/**
 * Brings a section into view just below the sticky turn banner, unless its top is already on screen
 * (on wide screens everything usually is, so nothing moves).
 */
export function revealBelowBanner(el: Element | null): void {
  if (!el) return;
  const bannerBottom = document.querySelector('.turn-banner')?.getBoundingClientRect().bottom ?? 0;
  const { top } = el.getBoundingClientRect();
  if (top >= bannerBottom && top < window.innerHeight * 0.6) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: window.scrollY + top - bannerBottom - 8, behavior: reduce ? 'auto' : 'smooth' });
}
