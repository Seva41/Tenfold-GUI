import { expect, it } from 'vitest';
import { COMMANDS, CONDITIONS, CUES, CUTAWAY_KITS, EVENT_TEMPLATES, ROUTE_STEPS, SHAPES } from '@tenfold-studio/core';
import { ICONS } from '../apps/editor/src/ui/icons';

it('todo ícono que nombra un descriptor existe', () => {
  const names = [COMMANDS, CONDITIONS, ROUTE_STEPS, EVENT_TEMPLATES, SHAPES, CUES, CUTAWAY_KITS].flatMap(r => Object.values(r as Record<string, { icon: string }>).map(v => v.icon));
  expect([...new Set(names)].filter(n => !ICONS[n])).toEqual([]);
});
