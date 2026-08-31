"use client";

import { useEffect, useState } from "react";

/** Live seconds remaining until `targetUnixSeconds` (never negative). */
export function useCountdown(targetUnixSeconds: number | undefined) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  if (!targetUnixSeconds) return { secondsLeft: undefined, isDue: false };
  const secondsLeft = Math.max(0, targetUnixSeconds - now);
  return { secondsLeft, isDue: secondsLeft === 0 };
}
