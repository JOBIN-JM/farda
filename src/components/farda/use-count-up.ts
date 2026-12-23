import { useEffect, useRef, useState } from "react";

/** Eases a displayed number towards its new value. The first render shows the value itself. */
export function useCountUp(value: number, ms = 350): number {
  const [shown, setShown] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: number | null = null;
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now;
      const t = reduced ? 1 : Math.min(1, (now - start) / ms);
      current.current = t === 1 ? value : Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      setShown(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);

  return shown;
}
