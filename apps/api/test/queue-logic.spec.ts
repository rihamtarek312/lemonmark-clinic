import { canTransition, nextState } from '@lm/shared';
import { estimate } from '../src/queue/queue-views.service';

describe('queue state machine', () => {
  it('allows the normal path and rejects invalid jumps', () => {
    expect(nextState('WAITING', 'CALL')).toBe('CALLED');
    expect(nextState('CALLED', 'START')).toBe('IN_CONSULTATION');
    expect(nextState('IN_CONSULTATION', 'COMPLETE')).toBe('COMPLETED');
    expect(nextState('SKIPPED', 'RESTORE')).toBe('WAITING');
    expect(canTransition('COMPLETED', 'CALL')).toBe(false);
    expect(() => nextState('WAITING', 'START')).toThrow();
  });
});

describe('wait-time estimate', () => {
  const now = Date.now();
  const line = [
    { id: 'a', state: 'IN_CONSULTATION' as const, expectedMinutes: 20, startedAt: new Date(now - 5 * 60000), calledAt: null },
    { id: 'b', state: 'WAITING' as const, expectedMinutes: 20, startedAt: null, calledAt: null },
    { id: 'c', state: 'WAITING' as const, expectedMinutes: 15, startedAt: null, calledAt: null },
  ];
  it('uses recent average, subtracts elapsed time and adds doctor delay', () => {
    expect(estimate(line, 'c', 12, 10, now)).toEqual({ ahead: 2, minutes: 7 + 12 + 10 });
  });
  it('falls back to service durations when there is no history', () => {
    expect(estimate(line, 'b', null, 0, now)).toEqual({ ahead: 1, minutes: 15 });
  });
  it('first in line has nothing ahead', () => {
    expect(estimate(line, 'a', 12, 0, now)).toEqual({ ahead: 0, minutes: 0 });
  });
});
