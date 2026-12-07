"use client";

import { MotionConfig } from "framer-motion";

/** Makes Framer Motion animations (modals, toasts) respect the user's reduced-motion setting. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}