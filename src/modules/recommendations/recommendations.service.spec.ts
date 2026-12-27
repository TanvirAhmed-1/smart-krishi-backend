import { toDecimals, toHectares } from '../../common/provenance';
import { detectBangladeshSeason } from './recommendations.service';

describe('Bangladesh Agronomic Helpers & Unit Conversions', () => {
  it('converts bigha, acre, decimal, and hectare accurately', () => {
    expect(toDecimals(1, 'bigha')).toBe(33);
    expect(toDecimals(1, 'acre')).toBe(100);
    expect(toHectares(1, 'hectare')).toBe(1);
    expect(toHectares(100, 'decimal')).toBeCloseTo(0.4047, 3);
  });

  it('maps Bangladesh calendar months to Robi, Kharif-1, and Kharif-2', () => {
    expect(detectBangladeshSeason(12)).toBe('Robi');
    expect(detectBangladeshSeason(1)).toBe('Robi');
    expect(detectBangladeshSeason(4)).toBe('Kharif-1');
    expect(detectBangladeshSeason(8)).toBe('Kharif-2');
  });
});
