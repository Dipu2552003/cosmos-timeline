import type { NavTarget } from '@/nav/types';
import { AU } from '@/core/units';
import { SOLAR_BODIES } from './bodiesData';

export const SOLAR_TARGETS: readonly NavTarget[] = SOLAR_BODIES.map((b) => ({
  id: b.id,
  label: b.name,
  frame: b.id,
  radius: b.radius,
  solid: true,
  litFrom: 'sun',
  viewDistance: b.radius * (b.id === 'saturn' ? 8 : 4),
  markerRange: [b.radius * 8, b.parent ? b.orbit * 40 : Math.max(b.orbit * 40, 3 * AU)],
}));
