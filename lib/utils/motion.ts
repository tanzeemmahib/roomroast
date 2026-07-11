export const motionPresets = {
  fadeUp: { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.32, ease: "easeOut" } },
  scaleIn: { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.24, ease: "easeOut" } },
  springPop: { type: "spring", stiffness: 520, damping: 28 },
  cardHover: { y: -4, scale: 1.01 },
  buttonTap: { scale: 0.97 },
  drawerTransition: { duration: 0.26, ease: [0.16, 1, 0.3, 1] },
  reactionFloat: { duration: 0.72, ease: [0.2, 0.75, 0.24, 1] },
  modalEnter: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
  tabIndicator: { type: "spring", stiffness: 460, damping: 36 },
} as const;

export const staggerContainer = {
  animate: {
    transition: {
      staggerChildren: 0.055,
    },
  },
} as const;

export const staggerItem = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
} as const;

export const pageTransition = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.24, ease: "easeOut" },
} as const;
