import { type ReactNode } from 'react';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import type { AppTab } from '../types';

export const TAB_ORDER: Record<AppTab, number> = {
  recipients: 0,
  compose: 1,
  send: 2,
  templates: 3,
};

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

export const pageSlideVariants: Variants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 34 : -34,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: {
      duration: 0.32,
      ease: EASE_OUT_EXPO,
    },
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -24 : 24,
    opacity: 0,
    transition: {
      duration: 0.2,
      ease: EASE_OUT_EXPO,
    },
  }),
};

export const reducedPageVariants: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { duration: 0.14 } },
  exit: { opacity: 0, transition: { duration: 0.12 } },
};

const staggerContainerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.03,
    },
  },
};

const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.34,
      ease: EASE_OUT_EXPO,
    },
  },
};

export function StaggerView({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function GlassReveal({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div variants={staggerItemVariants} className={className}>
      {children}
    </motion.div>
  );
}
