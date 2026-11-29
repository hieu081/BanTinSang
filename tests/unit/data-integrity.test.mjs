import { describe, expect, it } from 'vitest';
import { PARTS } from '../../js/data/parts.js';
import { BOARDS, CONNECTORS } from '../../js/data/pinouts.js';
import { INDUCTION_ERRORS, MULTIMETER_GUIDES, WELDER_FAULTS } from '../../js/data/repair.js';
import { dailySparkIndex, SPARKS } from '../../js/data/sparks.js';

describe('Offline mechatronics & repair databases', () => {
  it('contains 75 engineering sparks with unique IDs and valid daily index', () => {
    expect(SPARKS.length).toBe(75);
    const ids = new Set(SPARKS.map((s) => s.id));
    expect(ids.size).toBe(SPARKS.length);
    const idx = dailySparkIndex(new Date('2026-11-30T07:00:00Z'));
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(SPARKS.length);
  });

  it('contains full E0–E8 induction cooker codes, welder faults, and both Digital + Analog VOM guides', () => {
    const codes = INDUCTION_ERRORS.map((e) => e.code).join(' ');
    for (const c of ['E0', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8']) {
      expect(codes).toContain(c);
    }
    expect(WELDER_FAULTS.length).toBeGreaterThanOrEqual(5);
    expect(MULTIMETER_GUIDES.length).toBeGreaterThanOrEqual(7);
    for (const g of MULTIMETER_GUIDES) {
      expect(g.digital).toBeTruthy();
      expect(g.analog).toBeTruthy();
    }
  });

  it('includes core induction cooker, welder, and MCU parts & pinouts', () => {
    const partNames = PARTS.map((p) => p.name).join(' ');
    for (const key of ['H20R1203', 'VIPER12A', 'LM339', 'LM317']) {
      expect(partNames).toContain(key);
    }
    expect(Object.keys(BOARDS)).toEqual(expect.arrayContaining(['esp32', 'stm32', 'nano', 'pico']));
    expect(CONNECTORS.length).toBeGreaterThanOrEqual(3);
  });
});
