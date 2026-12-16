export const ORNIX_EASE: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

export const pageTransition = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.2, ease: ORNIX_EASE },
};

export const modalTransition = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
  transition: { duration: 0.18, ease: ORNIX_EASE },
};

export function staggerItemDelay(index: number): number {
  return Math.min(index, 7) * 0.04;
}
