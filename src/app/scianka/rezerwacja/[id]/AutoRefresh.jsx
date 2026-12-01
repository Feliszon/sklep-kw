"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Odświeża dane strony co `everyMs`, najwyżej `times` razy (np. czekając na webhook P24 albo na aktywację kodu). */
export default function AutoRefresh({ everyMs, times }) {
  const router = useRouter();

  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      router.refresh();
      if (count >= times) clearInterval(timer);
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs, times]);

  return null;
}
