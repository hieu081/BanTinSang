// js/calculators/motor.js — Motor & VFD Calculators (3.5) — Phân biệt lý thuyết vs vận hành thực tế

/** 1. Động cơ cảm ứng xoay chiều & Biến tần (VFD) */
export function calcInductionMotorVfd({
  freqHz = 50,
  poles = 4,
  actualRpm = 1440,
  powerKw = 1.5,
  voltageV = 380,
  currentA = 3.4,
  pf = 0.85,
  phases = 3,
  gearRatio = 1,
  gearEffPct = 92,
}) {
  if (
    !Number.isFinite(freqHz) ||
    freqHz <= 0 ||
    !Number.isInteger(poles) ||
    poles < 2 ||
    poles % 2 !== 0 ||
    !Number.isFinite(actualRpm) ||
    actualRpm < 0 ||
    !Number.isFinite(powerKw) ||
    powerKw <= 0 ||
    !Number.isFinite(gearRatio) ||
    gearRatio <= 0 ||
    !Number.isFinite(gearEffPct) ||
    gearEffPct <= 0 ||
    gearEffPct > 100
  ) {
    return {
      error:
        'Tần số > 0, số cực P phải là số nguyên chẵn (2, 4, 6, 8…), công suất > 0, tỷ số hộp số > 0.',
    };
  }

  const polePairs = poles / 2;
  const syncRpm = (120 * freqHz) / poles;
  const slipPct = actualRpm > 0 ? ((syncRpm - actualRpm) / syncRpm) * 100 : 0;
  const rpmForTorque = actualRpm > 0 ? actualRpm : syncRpm;
  const omegaRadS = (rpmForTorque * 2 * Math.PI) / 60;
  const torqueNm = (powerKw * 1000) / omegaRadS; // = 9549.297 * P_kW / n

  // Công suất điện đầu vào & hiệu suất tổng
  let elecPowerKw = null;
  let motorEfficiencyPct = null;
  if (
    Number.isFinite(voltageV) &&
    voltageV > 0 &&
    Number.isFinite(currentA) &&
    currentA > 0 &&
    Number.isFinite(pf) &&
    pf > 0 &&
    pf <= 1
  ) {
    const factor = phases === 3 ? Math.sqrt(3) : 1;
    elecPowerKw = (factor * voltageV * currentA * pf) / 1000;
    motorEfficiencyPct = elecPowerKw > 0 ? (powerKw / elecPowerKw) * 100 : null;
  }

  const gearOutRpm = rpmForTorque / gearRatio;
  const gearOutTorqueNm = torqueNm * gearRatio * (gearEffPct / 100);
  const powerHp = powerKw / 0.745699872;

  const warnings = [];
  if (actualRpm > syncRpm) {
    warnings.push(
      `Tốc độ thực (${actualRpm} RPM) > tốc độ đồng bộ (${syncRpm.toFixed(1)} RPM) — động cơ đang ở chế độ máy phát / hãm tái sinh (slip âm)!`,
    );
  } else if (slipPct > 10 && actualRpm > 0) {
    warnings.push(
      `Độ trượt ${slipPct.toFixed(1)}% (> 10%) cao bất thường đối với động cơ lồng sóc tiêu chuẩn — kiểm tra quá tải hoặc sụt áp!`,
    );
  }
  if (freqHz < 20) {
    warnings.push(
      'VFD chạy < 20 Hz: quạt làm mát gắn trục động cơ quay chậm — cần quạt cưỡng bức độc lập nếu chạy liên tục.',
    );
  }
  if (freqHz > 60) {
    warnings.push(
      'VFD chạy trên tần số định mức (vùng suy giảm từ thông / Field Weakening): mô-men cực đại giảm tỷ lệ nghịch với tần số.',
    );
  }
  if (motorEfficiencyPct !== null && motorEfficiencyPct > 100) {
    warnings.push(
      'Hiệu suất tính toán > 100% — kiểm tra lại giá trị V, I, cos(φ) và công suất trục thực tế.',
    );
  }

  return {
    polePairs,
    syncRpm,
    slipPct,
    torqueNm,
    omegaRadS,
    mechPowerW: powerKw * 1000,
    powerHp,
    elecPowerKw,
    motorEfficiencyPct,
    gearOutRpm,
    gearOutTorqueNm,
    warnings,
    steps: [
      `Số đôi cực p = P/2 = ${polePairs}; Tốc độ đồng bộ n_s = 120·f/P = ${syncRpm.toFixed(1)} RPM`,
      actualRpm > 0
        ? `Độ trượt s = (n_s - n)/n_s = ${slipPct.toFixed(2)}%`
        : 'Chưa nhập tốc độ thực -> tính mô-men theo tốc độ đồng bộ',
      `Mô-men trục động cơ: T = 9549.3 × P_kW / n = ${torqueNm.toFixed(3)} N·m`,
      `Đầu ra hộp số (${gearRatio}:1, η=${gearEffPct}%): ${gearOutRpm.toFixed(2)} RPM · ${gearOutTorqueNm.toFixed(3)} N·m`,
      elecPowerKw !== null
        ? `Công suất điện P_in = ${elecPowerKw.toFixed(3)} kW ⇒ Hiệu suất η ≈ ${motorEfficiencyPct.toFixed(1)}%`
        : null,
    ].filter(Boolean),
    assumption:
      'Giá trị lý thuyết ở chế độ xác lập định mức; khi vận hành thực tế với VFD cần xét thêm tổn hao sóng hài, đặc tuyến V/f và hệ số tải.',
    reference: 'IEC 60034-1; Chapman, Electric Machinery Fundamentals',
  };
}

/** 2. Chuyển đổi đơn vị công suất & mô-men (kW ↔ HP ↔ W) */
export function convertPowerUnit(val, unit = 'kw') {
  if (!Number.isFinite(val)) return { error: 'Nhập giá trị công suất hợp lệ.' };
  let kw = val;
  if (unit === 'w') kw = val / 1000;
  else if (unit === 'hp') kw = val * 0.745699872;
  else if (unit === 'ps') kw = val * 0.73549875;
  return {
    kw,
    w: kw * 1000,
    hp: kw / 0.745699872,
    ps: kw / 0.73549875,
  };
}
