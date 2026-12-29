import { describe, expect, it } from 'vitest';
import { dialMax } from '@/ui/charts';
import { hatchColor } from '@/ui/food';

describe('kitchen scale dial', () => {
  it('runs past the goal in five round steps', () => {
    expect(dialMax(0, 2000)).toBe(2500);
    expect(dialMax(5000, 2180)).toBe(2500);
    expect(dialMax(0, 8368)).toBe(10000);
    expect(dialMax(0, 60000)).toBeGreaterThan(60000);
  });

  it('follows what was eaten when there is no goal', () => {
    expect(dialMax(0, undefined)).toBe(2500);
    expect(dialMax(3000, undefined)).toBe(5000);
  });
});

describe('hatch colours', () => {
  it('uses the category, and a stable colour for foods without one', () => {
    expect(hatchColor('Drinks', 'Water')).toBe('#5cc2b0');
    expect(hatchColor(undefined, 'Kroket')).toBe(hatchColor(undefined, 'Kroket'));
  });
});
