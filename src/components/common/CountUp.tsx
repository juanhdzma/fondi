import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';

export function CountUp({ value, format }: { value: number; format: (value: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const shownRef = useRef(reduced ? value : 0);
  const animated = useRef(false);

  useEffect(() => {
    if (reduced || animated.current) {
      setShown(value);
      shownRef.current = value;
      return;
    }
    const controls = animate(shownRef.current, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: latest => {
        shownRef.current = latest;
        setShown(latest);
      },
      onComplete: () => { animated.current = true; },
    });
    return () => controls.stop();
  }, [value, reduced]);

  return (
    <>
      <span aria-hidden="true">{format(animated.current ? value : shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
