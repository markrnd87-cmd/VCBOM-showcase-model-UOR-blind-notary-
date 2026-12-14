import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';

interface NumberTickerProps {
  value: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  prefix = '',
  suffix = '',
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const currentRef = useRef<number>(value);

  useEffect(() => {
    if (prefersReducedMotion) {
      currentRef.current = value;
      setDisplayValue(value);
      return;
    }

    const startVal = currentRef.current;
    const endVal = value;
    if (startVal === endVal) return;

    const durationMs = 260;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out for crisp settling within budget
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + (endVal - startVal) * eased);
      currentRef.current = next;
      setDisplayValue(next);
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        currentRef.current = endVal;
        setDisplayValue(endVal);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, prefersReducedMotion]);

  return (
    <span className={cn('font-mono tabular-nums inline-block', className)}>
      {prefix}
      {displayValue.toLocaleString()}
      {suffix}
    </span>
  );
};

interface AnimatedBeamProps {
  status: 'pass' | 'fail' | 'blocked';
  className?: string;
}

export const AnimatedBeam: React.FC<AnimatedBeamProps> = ({ status, className }) => {
  const prefersReducedMotion = useReducedMotion();
  const gradId = React.useId().replace(/:/g, '');

  const strokeColor =
    status === 'pass' ? '#1F8A5B' : status === 'fail' ? '#B91C1C' : '#CBD5E1';

  return (
    <div
      className={cn('flex items-center justify-center shrink-0 w-10 sm:w-14 h-6', className)}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 20" className="w-full h-full overflow-visible">
        <defs>
          <linearGradient id={`beam-${gradId}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
            <stop offset="50%" stopColor={strokeColor} stopOpacity="1" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.2" />
          </linearGradient>
        </defs>

        <path
          d="M 2 10 L 58 10"
          fill="none"
          stroke={status === 'blocked' ? '#e2e8f0' : strokeColor}
          strokeOpacity={status === 'blocked' ? 1 : 0.25}
          strokeWidth={2}
          strokeDasharray={status === 'blocked' ? '4 4' : undefined}
        />

        {status !== 'blocked' && !prefersReducedMotion && (
          <motion.path
            d="M 2 10 L 58 10"
            fill="none"
            stroke={`url(#beam-${gradId})`}
            strokeWidth={2.5}
            strokeLinecap="round"
            initial={{ pathLength: 0.35, pathOffset: 0 }}
            animate={
              status === 'pass'
                ? { pathOffset: [0, 0.7] }
                : { pathLength: 0.45, pathOffset: 0 }
            }
            transition={
              status === 'pass'
                ? { duration: 1.35, repeat: Infinity, ease: 'linear' }
                : { duration: 0.2 }
            }
          />
        )}

        <polygon
          points="56,6 63,10 56,14"
          fill={status === 'blocked' ? '#cbd5e1' : strokeColor}
        />
      </svg>
    </div>
  );
};
