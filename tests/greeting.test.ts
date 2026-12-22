import { greetingFor } from '@/utils/greeting';

const at = (h: number) => new Date(2026, 0, 1, h, 0, 0);

describe('greetingFor', () => {
  it.each([
    [3, 'Good evening'],
    [5, 'Good morning'],
    [11, 'Good morning'],
    [12, 'Good afternoon'],
    [17, 'Good afternoon'],
    [18, 'Good evening'],
    [23, 'Good evening'],
  ])('hour %i -> %s', (hour, expected) => {
    expect(greetingFor(at(hour))).toBe(expected);
  });
});
