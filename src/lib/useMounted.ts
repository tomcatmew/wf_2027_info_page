"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** false during server rendering and hydration, true afterwards (no setState-in-effect). */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

const subscribeMinute = (cb: () => void) => {
  const id = setInterval(cb, 60_000);
  return () => clearInterval(id);
};

/** Current time rounded to the minute on the client; null during server rendering and hydration. */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / 60_000) * 60_000,
    () => null,
  );
}
