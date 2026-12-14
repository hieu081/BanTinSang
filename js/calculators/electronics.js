// js/calculators/electronics.js — Pure Electronics Calculators (3.1) — 100% Offline, có giả thiết & cảnh báo vật lý

export function parseNumberList(raw) {
  return String(raw || '')
    .split(/[\s,;]+/)
    .map((x) => Number(x.replace(',', '.')))
    .filter((v) => Number.isFinite(v));
}

/** 1. Điện trở ghép Nối tiếp & Song song (N điện trở bất kỳ) */
export function calcSeriesParallelResistance(values) {
  const list = Array.isArray(values) ? values.map(Number) : parseNumberList(values);
  if (!list.length || list.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { error: 'Nhập ít nhất 1 giá trị điện trở (> 0 Ω, hữu hạn).' };
  }
  const rSeries = list.reduce((s, r) => s + r, 0);
  const invSum = list.reduce((s, r) => s + 1 / r, 0);
  const rParallel = 1 / invSum;
  return {
    count: list.length,
    rSeries,
    rParallel,
    steps: [
      `Nối tiếp: R_eq = ${list.join(' + ')} = ${rSeries.toPrecision(5)} Ω`,
      `Song song: 1/R_eq = Σ(1/R_i) = ${invSum.toPrecision(5)} S ⇒ R_eq = ${rParallel.toPrecision(5)} Ω`,
    ],
    assumption: 'Các điện trở tuyến tính cùng nhiệt độ, bỏ qua điện trở dây dẫn và mối hàn.',
    reference: 'IEC 60050; Sedra & Smith, Microelectronic Circuits',
  };
}

/** 2. Tụ điện: Nối tiếp, Song song, Năng lượng tích trữ & Dung kháng Xc */
export function calcCapacitance({ values, voltageV = 0, freqHz = 0 }) {
  const list = Array.isArray(values) ? values.map(Number) : parseNumberList(values);
  if (!list.length || list.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { error: 'Nhập danh sách điện dung (µF) > 0 hữu hạn.' };
  }
  if (!Number.isFinite(voltageV) || voltageV < 0 || !Number.isFinite(freqHz) || freqHz < 0) {
    return { error: 'Điện áp (V) và tần số (Hz) phải ≥ 0 hữu hạn.' };
  }
  const cParallelUf = list.reduce((s, c) => s + c, 0);
  const cSeriesUf = 1 / list.reduce((s, c) => s + 1 / c, 0);
  const cParF = cParallelUf * 1e-6;
  const energyJ = voltageV > 0 ? 0.5 * cParF * voltageV * voltageV : 0;
  const chargeMc = voltageV > 0 ? cParF * voltageV * 1000 : 0;
  const xcParOhm = freqHz > 0 ? 1 / (2 * Math.PI * freqHz * cParF) : null;
  const warnings = [];
  if (voltageV >= 50 && energyJ >= 0.5) {
    warnings.push(
      `CẢNH BÁO AN TOÀN: Tụ tích năng lượng ${energyJ.toFixed(2)} J ở ${voltageV}V — bắt buộc xả tụ qua điện trở công suất trước khi đo/sửa!`,
    );
  }
  return {
    cParallelUf,
    cSeriesUf,
    energyJ,
    chargeMc,
    xcParOhm,
    warnings,
    steps: [
      `Song song: C_p = ΣC_i = ${cParallelUf.toPrecision(5)} µF`,
      `Nối tiếp: C_s = 1 / Σ(1/C_i) = ${cSeriesUf.toPrecision(5)} µF`,
      voltageV > 0 ? `Năng lượng (mắc song song): E = ½·C·V² = ${energyJ.toPrecision(4)} J` : null,
      xcParOhm !== null
        ? `Dung kháng tại ${freqHz} Hz: X_C = 1/(2πfC) = ${xcParOhm.toPrecision(4)} Ω`
        : null,
    ].filter(Boolean),
    assumption: 'Tụ điện lý tưởng (bỏ qua ESR, ESL và dòng rò).',
    reference: 'Horowitz & Hill, The Art of Electronics, Ch. 1',
  };
}

/** 3. Hằng số thời gian RL (L tính theo mH, R tính theo Ω) */
export function calcRL(rOhm, lMh) {
  if (!Number.isFinite(rOhm) || !Number.isFinite(lMh) || rOhm <= 0 || lMh <= 0) {
    return { error: 'Nhập R (> 0 Ω) và L (> 0 mH) hữu hạn.' };
  }
  const lH = lMh / 1000;
  const tauS = lH / rOhm;
  const fcHz = rOhm / (2 * Math.PI * lH);
  const t99S = 5 * tauS;
  return {
    tauS,
    tauMs: tauS * 1000,
    fcHz,
    t99S,
    steps: [
      `τ = L / R = ${lH.toExponential(3)} / ${rOhm} = ${(tauS * 1000).toPrecision(4)} ms`,
      `Tần số cắt (-3 dB): f_c = R / (2πL) = ${fcHz.toPrecision(4)} Hz`,
      `Thời gian xác lập (99.3%): 5τ = ${(t99S * 1000).toPrecision(4)} ms`,
    ],
    assumption: 'Cuộn cảm tuyến tính không bão hòa từ lõi, bỏ qua điện dung ký sinh cuộn dây.',
    reference: 'Nilsson & Riedel, Electric Circuits',
  };
}

/** 4. Công suất điện (DC, AC 1 pha, AC 3 pha) */
export function calcElectricalPower({ mode = 'dc', voltageV, currentA, pf = 1 }) {
  if (!Number.isFinite(voltageV) || !Number.isFinite(currentA) || voltageV <= 0 || currentA <= 0) {
    return { error: 'Điện áp (V) và dòng điện (A) phải > 0 hữu hạn.' };
  }
  if (!Number.isFinite(pf) || pf <= 0 || pf > 1) {
    return { error: 'Hệ số công suất cos(φ) phải nằm trong (0, 1].' };
  }
  const warnings = [];
  if (voltageV >= 50) {
    warnings.push('Điện áp ≥ 50V: tuân thủ quy tắc cách ly và bảo hộ an toàn điện.');
  }
  if (mode === 'dc') {
    const pW = voltageV * currentA;
    return {
      mode,
      activeW: pW,
      apparentVA: pW,
      reactiveVar: 0,
      warnings,
      steps: [`P = V × I = ${voltageV} × ${currentA} = ${pW.toFixed(2)} W`],
      assumption: 'Mạch điện một chiều ổn định (DC).',
      reference: 'IEC 60050',
    };
  }
  const factor = mode === 'ac3' ? Math.sqrt(3) : 1;
  const apparentVA = factor * voltageV * currentA;
  const activeW = apparentVA * pf;
  const sinPhi = Math.sqrt(Math.max(0, 1 - pf * pf));
  const reactiveVar = apparentVA * sinPhi;
  return {
    mode,
    activeW,
    apparentVA,
    reactiveVar,
    warnings,
    steps: [
      `Công suất biểu kiến: S = ${mode === 'ac3' ? '√3·V_L·I_L' : 'V·I'} = ${apparentVA.toFixed(2)} VA`,
      `Công suất tác dụng: P = S·cos(φ) = ${activeW.toFixed(2)} W`,
      `Công suất phản kháng: Q = S·sin(φ) = ${reactiveVar.toFixed(2)} VAr`,
    ],
    assumption:
      mode === 'ac3'
        ? 'Hệ thống AC 3 pha hình sin cân bằng, V là điện áp dây (V_L), I là dòng dây (I_L).'
        : 'Mạch AC 1 pha hình sin chuẩn (giá trị RMS).',
    reference: 'IEC 60050; Chapman, Electric Machinery Fundamentals',
  };
}

/** 5. Thời gian chạy Pin (Battery Runtime) */
export function calcBatteryRuntime({ capacityMah, loadMa, efficiencyPct = 85, dodPct = 80 }) {
  if (
    !Number.isFinite(capacityMah) ||
    !Number.isFinite(loadMa) ||
    !Number.isFinite(efficiencyPct) ||
    !Number.isFinite(dodPct) ||
    capacityMah <= 0 ||
    loadMa <= 0 ||
    efficiencyPct <= 0 ||
    efficiencyPct > 100 ||
    dodPct <= 0 ||
    dodPct > 100
  ) {
    return { error: 'Nhập dung lượng (mAh), dòng tải (mA) > 0; hiệu suất & DoD trong (0, 100]%.' };
  }
  const usableMah = capacityMah * (dodPct / 100) * (efficiencyPct / 100);
  const hours = usableMah / loadMa;
  const cRate = loadMa / capacityMah;
  const warnings = [];
  if (cRate > 2) {
    warnings.push(
      `Dòng xả tương đương ${cRate.toFixed(2)}C (> 2C): dung lượng khả dụng thực tế giảm mạnh do hiệu ứng Peukert & sụt áp nội trở.`,
    );
  }
  return {
    usableMah,
    hours,
    minutes: hours * 60,
    cRate,
    warnings,
    steps: [
      `Dung lượng khả dụng = ${capacityMah} × ${dodPct}% × ${efficiencyPct}% = ${usableMah.toFixed(1)} mAh`,
      `Thời gian chạy ≈ ${usableMah.toFixed(1)} / ${loadMa} = ${hours.toFixed(2)} giờ (${Math.round(hours * 60)} phút)`,
      `Tốc độ xả: ${cRate.toFixed(3)} C`,
    ],
    assumption:
      'Tải dòng trung bình không đổi ở 25°C; tính đến độ sâu xả an toàn (DoD) và hiệu suất mạch nguồn (DC-DC).',
    reference: 'IEC 62133; TI Application Note SLVA494',
  };
}

/** 6. Độ phân giải ADC & DAC */
export function calcAdcDac({ bits = 12, vRef = 3.3, rawCode = null, vInput = null, mode = 'adc' }) {
  if (!Number.isInteger(bits) || bits < 1 || bits > 32) {
    return { error: 'Số bit độ phân giải phải là số nguyên từ 1 đến 32.' };
  }
  if (!Number.isFinite(vRef) || vRef <= 0) {
    return { error: 'Điện áp tham chiếu V_ref phải > 0 V.' };
  }
  const levels = Math.pow(2, bits);
  const maxCode = levels - 1;
  const lsbEndpointV = vRef / maxCode;
  const lsbIdealV = vRef / levels;
  let vOut = null;
  let codeOut = null;
  const warnings = [];

  if (rawCode !== null && rawCode !== '' && Number.isFinite(Number(rawCode))) {
    const rc = Number(rawCode);
    if (rc < 0 || rc > maxCode) {
      warnings.push(`Mã số ${rc} nằm ngoài dải [0, ${maxCode}] của bộ ${bits}-bit.`);
    }
    const clamped = Math.max(0, Math.min(maxCode, rc));
    vOut = clamped * lsbEndpointV;
  }
  if (vInput !== null && vInput !== '' && Number.isFinite(Number(vInput))) {
    const vi = Number(vInput);
    if (vi < 0 || vi > vRef) {
      warnings.push(
        `Điện áp đầu vào ${vi}V nằm ngoài dải [0, ${vRef}V] — nguy cơ bão hòa hoặc hỏng chân MCU!`,
      );
    }
    codeOut = Math.round(Math.max(0, Math.min(vRef, vi)) / lsbEndpointV);
  }
  return {
    bits,
    levels,
    maxCode,
    lsbEndpointMv: lsbEndpointV * 1000,
    lsbIdealMv: lsbIdealV * 1000,
    snrIdealDb: 6.02 * bits + 1.76,
    vOut,
    codeOut,
    warnings,
    steps: [
      `Số mức lượng tử: 2^${bits} = ${levels.toLocaleString('en-US')} (mã 0..${maxCode})`,
      `V_LSB (endpoint V_ref/(2^N-1)) = ${(lsbEndpointV * 1000).toFixed(4)} mV`,
      `SNR lý tưởng (SQNR) = 6.02·N + 1.76 = ${(6.02 * bits + 1.76).toFixed(2)} dB`,
      vOut !== null ? `Điện áp ứng với mã ${rawCode}: ${vOut.toFixed(4)} V` : null,
      codeOut !== null
        ? `Mã số ứng với ${vInput} V: ${codeOut} (0x${codeOut.toString(16).toUpperCase()})`
        : null,
    ].filter(Boolean),
    assumption: `${mode.toUpperCase()} đơn cực lý tưởng [0, V_ref], bỏ qua offset, gain error, INL/DNL và nhiễu nhiệt.`,
    reference: 'Analog Devices MT-001; ST AN2834 (STM32 ADC accuracy)',
  };
}

/** 7. Chuyển đổi Tần số ↔ Chu kỳ ↔ Tần số góc */
export function calcFreqPeriod({ value, unit = 'hz' }) {
  if (!Number.isFinite(value) || value <= 0) {
    return { error: 'Nhập giá trị tần số hoặc chu kỳ > 0 hữu hạn.' };
  }
  let freqHz;
  if (unit === 'hz') freqHz = value;
  else if (unit === 'khz') freqHz = value * 1e3;
  else if (unit === 'mhz') freqHz = value * 1e6;
  else if (unit === 's') freqHz = 1 / value;
  else if (unit === 'ms') freqHz = 1e3 / value;
  else if (unit === 'us') freqHz = 1e6 / value;
  else return { error: 'Đơn vị không hợp lệ.' };

  const periodS = 1 / freqHz;
  const omegaRadS = 2 * Math.PI * freqHz;
  return {
    freqHz,
    periodS,
    periodMs: periodS * 1e3,
    periodUs: periodS * 1e6,
    omegaRadS,
    steps: [
      `f = ${freqHz.toPrecision(5)} Hz`,
      `T = 1/f = ${(periodS * 1e3).toPrecision(5)} ms = ${(periodS * 1e6).toPrecision(5)} µs`,
      `ω = 2πf = ${omegaRadS.toPrecision(5)} rad/s`,
    ],
    assumption: 'Tín hiệu tuần hoàn chuẩn.',
    reference: 'IEC 60050',
  };
}

/** 8. Bộ chuyển đổi nguồn xung cơ bản (Buck / Boost CCM sơ bộ) */
export function calcPowerConverter({
  topology = 'buck',
  vIn,
  vOut,
  iOutA,
  fSwKhz = 100,
  effPct = 90,
  ripplePct = 30,
}) {
  if (
    !Number.isFinite(vIn) ||
    !Number.isFinite(vOut) ||
    !Number.isFinite(iOutA) ||
    !Number.isFinite(fSwKhz) ||
    !Number.isFinite(effPct) ||
    !Number.isFinite(ripplePct) ||
    vIn <= 0 ||
    vOut <= 0 ||
    iOutA <= 0 ||
    fSwKhz <= 0 ||
    effPct <= 0 ||
    effPct > 100 ||
    ripplePct <= 0 ||
    ripplePct > 100
  ) {
    return { error: 'Nhập đầy đủ Vin, Vout, Iout, f_sw > 0 và hiệu suất/ripple trong (0, 100]%.' };
  }
  const eta = effPct / 100;
  const fSw = fSwKhz * 1000;
  const warnings = [
    'Công thức chế độ dẫn liên tục (CCM) sơ bộ — bắt buộc chọn dòng bão hòa cuộn cảm I_sat > 1.3 × I_L_peak và kiểm tra ổn định vòng hồi tiếp.',
  ];

  if (topology === 'buck') {
    if (vOut >= vIn) return { error: 'Mạch Buck hạ áp yêu cầu V_out < V_in.' };
    const duty = vOut / (vIn * eta);
    if (duty >= 1) return { error: 'Duty cycle ≥ 100% do hiệu suất thấp và V_out quá sát V_in.' };
    const dIl = iOutA * (ripplePct / 100);
    const lH = ((vIn - vOut) * duty) / (fSw * dIl);
    const iPeak = iOutA + dIl / 2;
    const iInAvg = (vOut * iOutA) / (vIn * eta);
    return {
      topology,
      dutyPct: duty * 100,
      inductanceUh: lH * 1e6,
      rippleCurrentA: dIl,
      iPeakA: iPeak,
      iInAvgA: iInAvg,
      warnings,
      steps: [
        `Duty cycle D = V_out / (V_in · η) = ${(duty * 100).toFixed(2)}%`,
        `Dòng gợn cuộn cảm ΔI_L = ${ripplePct}% × ${iOutA} = ${dIl.toFixed(3)} A`,
        `Điện cảm tối thiểu L = (V_in - V_out)·D / (f_sw·ΔI_L) = ${(lH * 1e6).toFixed(2)} µH`,
        `Dòng đỉnh cuộn cảm I_peak = I_out + ΔI_L/2 = ${iPeak.toFixed(3)} A`,
      ],
      assumption:
        'Buck converter hoạt động ở chế độ CCM, bỏ qua điện áp rơi diode/MOSFET chi tiết.',
      reference: 'Texas Instruments SLVA477B (Basic Calculation of a Buck Converter Power Stage)',
    };
  }

  // Boost
  if (vOut <= vIn) return { error: 'Mạch Boost tăng áp yêu cầu V_out > V_in.' };
  const duty = 1 - (vIn * eta) / vOut;
  if (duty <= 0 || duty >= 0.92) {
    warnings.push(
      'Duty cycle > 85–90% trên mạch Boost gây tổn hao rất cao và dễ mất ổn định — cân nhắc topology Flyback/SEPIC.',
    );
  }
  const iInAvg = (vOut * iOutA) / (vIn * eta);
  const dIl = iInAvg * (ripplePct / 100);
  const lH = (vIn * duty) / (fSw * dIl);
  const iPeak = iInAvg + dIl / 2;
  return {
    topology,
    dutyPct: duty * 100,
    inductanceUh: lH * 1e6,
    rippleCurrentA: dIl,
    iPeakA: iPeak,
    iInAvgA: iInAvg,
    warnings,
    steps: [
      `Duty cycle D = 1 - (V_in · η) / V_out = ${(duty * 100).toFixed(2)}%`,
      `Dòng đầu vào trung bình I_in ≈ ${iInAvg.toFixed(3)} A, ΔI_L = ${dIl.toFixed(3)} A`,
      `Điện cảm tối thiểu L = (V_in · D) / (f_sw · ΔI_L) = ${(lH * 1e6).toFixed(2)} µH`,
      `Dòng đỉnh cuộn cảm I_peak = ${iPeak.toFixed(3)} A`,
    ],
    assumption: 'Boost converter hoạt động ở chế độ CCM lý tưởng.',
    reference: 'Texas Instruments SLVA372D (Basic Calculation of a Boost Converter Power Stage)',
  };
}

/** 9. Tỷ số Biến áp (Transformer Ratio & Impedance Reflection) */
export function calcTransformer({ v1, v2, i2 = 0, z2 = 0 }) {
  if (!Number.isFinite(v1) || !Number.isFinite(v2) || v1 <= 0 || v2 <= 0) {
    return { error: 'Nhập điện áp sơ cấp V1 và thứ cấp V2 (> 0 V) hữu hạn.' };
  }
  if (!Number.isFinite(i2) || i2 < 0 || !Number.isFinite(z2) || z2 < 0) {
    return { error: 'Dòng tải I2 và trở kháng Z2 phải ≥ 0.' };
  }
  const turnsRatio = v1 / v2; // a = N1 / N2
  const i1 = i2 > 0 ? i2 / turnsRatio : 0;
  const powerVA = i2 > 0 ? v2 * i2 : 0;
  const z1Reflected = z2 > 0 ? turnsRatio * turnsRatio * z2 : 0;
  return {
    turnsRatio,
    i1,
    powerVA,
    z1Reflected,
    steps: [
      `Tỷ số vòng dây a = N1/N2 = V1/V2 = ${turnsRatio.toPrecision(4)}`,
      i2 > 0
        ? `Dòng sơ cấp I1 = I2 / a = ${i1.toPrecision(4)} A (S = ${powerVA.toFixed(1)} VA)`
        : null,
      z2 > 0 ? `Trở kháng quy đổi về sơ cấp Z1 = a² · Z2 = ${z1Reflected.toPrecision(4)} Ω` : null,
    ].filter(Boolean),
    assumption: 'Biến áp lý tưởng (bỏ qua dòng từ hóa, tổn hao đồng và lõi thép).',
    reference: 'Chapman, Electric Machinery Fundamentals',
  };
}
