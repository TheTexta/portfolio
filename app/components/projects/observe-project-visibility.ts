export function observeProjectVisibility(
  element: Element,
  onChange: (visible: boolean) => void,
) {
  let inView = false;
  const sync = () => onChange(inView && !document.hidden);
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1);
      inView = !!entry?.isIntersecting && entry.intersectionRatio > 0;
      sync();
    },
    // Touching the viewport edge counts as intersecting at threshold zero.
    { threshold: Number.EPSILON },
  );
  observer.observe(element);
  document.addEventListener("visibilitychange", sync);
  return () => {
    observer.disconnect();
    observer.takeRecords();
    document.removeEventListener("visibilitychange", sync);
  };
}
