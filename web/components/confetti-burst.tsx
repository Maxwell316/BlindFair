"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

const COLORS = ["#1d3fdd", "#3358ff", "#0a1c8a", "#0e7c5a", "#0b1020"];

/** A brief, restrained burst — house colours only, gone in a second. */
export function ConfettiBurst({ fire }: { fire: boolean }) {
  const reduce = useReducedMotion();
  const [pieces, setPieces] = useState<number[]>([]);

  useEffect(() => {
    if (fire && !reduce) {
      setPieces(Array.from({ length: 26 }, (_, i) => i));
      const t = setTimeout(() => setPieces([]), 1200);
      return () => clearTimeout(t);
    }
  }, [fire, reduce]);

  if (!pieces.length) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-visible" aria-hidden>
      {pieces.map((i) => {
        const angle = (i / pieces.length) * Math.PI * 2;
        const dist = 60 + Math.random() * 90;
        return (
          <motion.span
            key={i}
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5"
            style={{ backgroundColor: COLORS[i % COLORS.length] }}
            initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
            animate={{
              x: Math.cos(angle) * dist,
              y: Math.sin(angle) * dist + 40,
              opacity: 0,
              rotate: Math.random() * 320,
            }}
            transition={{ duration: 0.9 + Math.random() * 0.3, ease: "easeOut" }}
          />
        );
      })}
    </div>
  );
}
