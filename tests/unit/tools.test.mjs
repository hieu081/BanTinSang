import { describe, expect, it } from 'vitest';
import {
  calc3DPrintCost,
  calcBattery,
  calcBatteryPack,
  calcDivider,
  calcEncoder,
  calcLED,
  calcOhm,
  calcPcbTrace,
  calcPneumatic,
  calcPWM,
  calcRC,
  calcShunt,
  calcStepsPerMm,
  calcVoltageDrop,
  convertSpeed,
  convertTorque,
  decodeCapacitor,
  decodeColorResistor,
  decodeSMD,
  findResistorCombos,
  fmtCap,
  fmtFreq,
  fmtOhm,
} from '../../js/tools.js';

describe('Lab Tools formatting & decoders', () => {
  it('formats resistance, frequency, and capacitance units cleanly', () => {
    expect(fmtOhm(0)).toBe('0 Ω');
    expect(fmtOhm(0.22)).toBe('220 mΩ');
    expect(fmtOhm(470)).toBe('470 Ω');
    expect(fmtOhm(4700)).toBe('4.7 kΩ');
    expect(fmtOhm(2200000)).toBe('2.2 MΩ');
    expect(fmtOhm(-5)).toBe('—');

    expect(fmtFreq(50)).toBe('50 Hz');
    expect(fmtFreq(20000)).toBe('20 kHz');
    expect(fmtFreq(72000000)).toBe('72 MHz');
    expect(fmtFreq(0)).toBe('—');

    expect(fmtCap(22)).toBe('22 pF');
    expect(fmtCap(100000)).toBe('100 nF (0.1 µF)');
    expect(fmtCap(4700000)).toBe('4.7 µF (4700 nF)');
  });

  it('decodes 4-band and 5-band through-hole resistors', () => {
    const r4 = decodeColorResistor({
      bands: 4,
      b1: 'brown',
      b2: 'black',
      mult: 'orange',
      tol: 'gold',
    });
    expect(r4.ohms).toBe(10000);
    expect(r4.formatted).toBe('10 kΩ');
    expect(r4.tolPct).toBe(5);
    expect(r4.minOhms).toBeCloseTo(9500);
    expect(r4.maxOhms).toBeCloseTo(10500);

    const r5 = decodeColorResistor({
      bands: 5,
      b1: 'yellow',
      b2: 'violet',
      b3: 'black',
      mult: 'brown',
      tol: 'brown',
    });
    expect(r5.ohms).toBe(4700);
    expect(r5.formatted).toBe('4.7 kΩ');
    expect(r5.tolPct).toBe(1);
  });

  it('decodes 3-digit, 4-digit, R/K/M, jumper, and EIA-96 SMD resistors', () => {
    expect(decodeSMD('000')?.ohms).toBe(0);
    expect(decodeSMD('103')?.ohms).toBe(10000);
    expect(decodeSMD('4701')?.ohms).toBe(4700);
    expect(decodeSMD('4R7')?.ohms).toBeCloseTo(4.7);
    expect(decodeSMD('2K2')?.ohms).toBeCloseTo(2200);
    expect(decodeSMD('01C')?.ohms).toBe(10000);
    expect(decodeSMD('INVALID')?.error).toBeTruthy();
  });

  it('decodes ceramic/film capacitor codes', () => {
    expect(decodeCapacitor('104')?.pf).toBe(100000);
    expect(decodeCapacitor('472')?.pf).toBe(4700);
    expect(decodeCapacitor('220')?.pf).toBe(22);
    expect(decodeCapacitor('4R7')?.pf).toBeCloseTo(4.7);
    expect(decodeCapacitor('104K')?.note).toContain('±10%');
    expect(decodeCapacitor('XYZ')?.error).toBeTruthy();
  });
});

describe('Lab Tools electronics & mechatronics calculators', () => {
  it('calculates LED resistor, voltage divider, and Ohm law', () => {
    const led = calcLED(5, 2, 20);
    expect(led.rExact).toBeCloseTo(150);
    expect(led.rStd).toBeCloseTo(150);
    expect(calcLED(2, 3, 20).error).toBeTruthy();

    const div = calcDivider(12, 10000, 10000);
    expect(div.vout).toBeCloseTo(6);

    const ohm = calcOhm({ v: 12, i: 2 });
    expect(ohm.r).toBeCloseTo(6);
    expect(ohm.p).toBeCloseTo(24);
    expect(calcOhm({ v: 12 }).error).toBeTruthy();
  });

  it('calculates PCB trace width, shunt, RC filter, and STM32 timer PWM', () => {
    const pcb = calcPcbTrace(3, 1, 10);
    expect(pcb.extMm).toBeGreaterThan(1.0);
    expect(pcb.intMm).toBeGreaterThan(pcb.extMm);

    const shunt = calcShunt(5, 10, 50);
    expect(shunt.vShuntMv).toBeCloseTo(50);
    expect(shunt.pWatt).toBeCloseTo(0.25);
    expect(shunt.vAdcV).toBeCloseTo(2.5);

    const rc = calcRC(1000, 1e-6);
    expect(rc.fc).toBeCloseTo(159.155, 2);

    const pwm = calcPWM(72, 20000);
    expect(pwm.fActual).toBeCloseTo(20000, 2);
    expect(pwm.errPct).toBeLessThan(0.01);
  });

  it('calculates LiPo SoC, battery packs, resistor combos, voltage drop, mechanics & 3D print', () => {
    const bat = calcBattery(3, 12.6, 2200, 500);
    expect(bat.soc).toBe(100);
    expect(bat.status).toBe('ok');
    expect(calcBattery(3, 9.2, 2200, 500).status).toBe('danger');

    const pack = calcBatteryPack({ chem: 'liion', s: 3, p: 2, cellMah: 2600, cellAmp: 10 });
    expect(pack.totalCells).toBe(6);
    expect(pack.vNom).toBeCloseTo(11.1);
    expect(pack.capAh).toBeCloseTo(5.2);
    expect(pack.maxA).toBe(20);

    const combos = findResistorCombos(750);
    expect(combos.length).toBeGreaterThan(0);
    expect(combos[0].val).toBeCloseTo(750, 1);
    expect(combos[0].errPct).toBeCloseTo(0, 2);

    const vd = calcVoltageDrop({ vSrc: 12, currentA: 5, lengthM: 3, areaMm2: 0.823 });
    expect(vd.vDrop).toBeGreaterThan(0.5);
    expect(vd.vLoad).toBeCloseTo(12 - vd.vDrop, 4);

    expect(convertTorque(1, 'nm')?.kgfcm).toBeCloseTo(10.197, 2);
    expect(convertSpeed(60, 'rpm')?.rads).toBeCloseTo(2 * Math.PI, 4);

    const steps = calcStepsPerMm({ mode: 'leadscrew', fullSteps: 200, microstep: 16, lead: 8 });
    expect(steps.stepsPerMm).toBe(400);

    const enc = calcEncoder(600, 4, 60);
    expect(enc.cpr).toBe(2400);
    expect(enc.freqHz).toBe(2400);

    const pneu = calcPneumatic(32, 12, 6);
    expect(pneu.fPushN).toBeGreaterThan(pneu.fPullN);

    const p3d = calc3DPrintCost({
      grams: 45,
      pricePerKg: 280000,
      hours: 3.5,
      watts: 120,
      elecRate: 2500,
    });
    expect(p3d.total).toBeCloseTo(13650, 0);
  });
});
