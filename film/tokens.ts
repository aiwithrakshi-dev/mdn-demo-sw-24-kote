/*!
 * Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 * mydesignnexus
 */

import { CREDIT } from '../shared/credits';

export { CREDIT };

export const FILM = {
  width: 1920,
  height: 1080,
  fps: 30,
  colors: {
    bg: '#F6F5F1',
    surface: '#FFFFFF',
    surface2: '#EEECE6',
    line: '#DDDAD2',
    ink: '#15171A',
    ink2: '#5E6166',
    primary: '#0B6E79',
    onPrimary: '#FFFFFF',
    darkBg: '#101214',
    darkSurface: '#181B1E',
    darkPrimary: '#4FC3CF',
    badge: '#06454C',
  },
  fonts: {
    sans: 'Geist Variable, Geist, Arial, sans-serif',
    mono: 'Geist Mono Variable, Geist Mono, monospace',
  },
  motion: {
    xs: 0.1,
    sm: 0.18,
    md: 0.3,
    lg: 0.5,
    hero: 1,
    stagger: 0.03,
    offset: 12,
    headlineScale: 0.92,
    browserScale: 0.98,
    enterEase: 'power3.out',
    exitEase: 'power2.in',
  },
  watermark: {
    width: 192,
    height: 52,
    right: 24,
    bottom: 24,
  },
} as const;
