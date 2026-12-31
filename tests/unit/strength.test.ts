import { describe, expect, it } from 'vitest';
import { LADDERS, nextWeight, STRENGTH_DAY, weightKg, weightText } from '@/domain/exercises';
import { planSessionById, strengthEasySession } from '@/domain/plan';
import { LOADS } from '@/domain/readiness';

const ids = (template: ReturnType<typeof strengthEasySession>) => template.blocks.flatMap((block) => block.steps.flatMap((step) => step.exerciseId ?? []));

describe('strength exercises', () => {
  it('only uses exercises that exist, and every one loads a part of the body', () => {
    const loaded = new Set(Object.values(LOADS).flat());
    for (const day of Object.values(STRENGTH_DAY)) {
      for (const id of [...day.circuit, ...day.finisher]) {
        expect(LADDERS[id], id).toBeDefined();
        expect(loaded.has(id), id).toBe(true);
      }
    }
    expect(STRENGTH_DAY.body.circuit.concat(STRENGTH_DAY.body.finisher).some((id) => LADDERS[id]?.weight)).toBe(false);
  });

  it('fits the 45-minute slot with and without dumbbells', () => {
    for (const dumbbells of [false, true]) {
      const template = strengthEasySession('winter', 1, {}, undefined, false, { dumbbells });
      expect(template.durationMin).toBeGreaterThanOrEqual(42);
      expect(template.durationMin).toBeLessThanOrEqual(48);
      expect(planSessionById(template.id, {}, 117.75)?.id).toBe(template.id);
    }
  });

  it('leaves out what loads a very sore part, also with dumbbells', () => {
    expect(ids(strengthEasySession('winter', 1, {}, undefined, false, { dumbbells: true, sore: ['back'] }))).toEqual(['goblet-squat', 'push', 'side-plank', 'calf-raise']);
  });

  it('reads the stored weight, and a stored weight never changes the exercise', () => {
    expect(weightKg('rdl', {})).toBe(10);
    expect(weightText('rdl', { rdl: 12.5 })).toBe('12,5 kg in each hand');
    expect(weightText('push', { push: 2 })).toBe('');
    expect(strengthEasySession('winter', 1, { rdl: 24 }, undefined, false, { dumbbells: true }).blocks[0]?.steps[2]?.label).toBe('Romanian deadlifts');
  });

  it('moves the weight with the reps that were left', () => {
    expect((['0-1', '2-3', '4-5', '6+'] as const).map((left) => nextWeight('rdl', 10, left))).toEqual([8, 10, 12, 14]);
    expect(nextWeight('rdl', 10, undefined)).toBe(10);
    expect(nextWeight('rdl', 2, '0-1')).toBe(1);
    expect(nextWeight('rdl', 40, '6+')).toBe(40);
  });
});
