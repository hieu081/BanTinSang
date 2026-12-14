// js/calculators/cnc.js — CNC Machining, Mechanical Ratios, Unit Conversions & G-Code Reference (3.7)

/** 1. Tốc độ cắt (Vc), Số vòng quay trục chính (Spindle RPM), Lượng chạy dao (Feed Rate) & Chip Load */
export function calcCncMachining({
  diameterMm,
  cuttingSpeedMMin = null,
  spindleRpm = null,
  flutes = 4,
  chipLoadMm = 0.05,
}) {
  if (
    !Number.isFinite(diameterMm) ||
    diameterMm <= 0 ||
    !Number.isInteger(flutes) ||
    flutes < 1 ||
    !Number.isFinite(chipLoadMm) ||
    chipLoadMm <= 0
  ) {
    return {
      error:
        'Đường kính dao D (> 0 mm), số me cắt z (nguyên dương) và chipload f_z (> 0) phải hợp lệ.',
    };
  }
  let rpm;
  let vc;
  if (
    spindleRpm !== null &&
    spindleRpm !== '' &&
    Number.isFinite(Number(spindleRpm)) &&
    Number(spindleRpm) > 0
  ) {
    rpm = Number(spindleRpm);
    vc = (Math.PI * diameterMm * rpm) / 1000;
  } else if (
    cuttingSpeedMMin !== null &&
    cuttingSpeedMMin !== '' &&
    Number.isFinite(Number(cuttingSpeedMMin)) &&
    Number(cuttingSpeedMMin) > 0
  ) {
    vc = Number(cuttingSpeedMMin);
    rpm = (1000 * vc) / (Math.PI * diameterMm);
  } else {
    return { error: 'Nhập tốc độ cắt V_c (m/phút) hoặc số vòng quay trục chính n (RPM) > 0.' };
  }

  const feedRateMmMin = rpm * flutes * chipLoadMm;
  const feedPerRevMm = flutes * chipLoadMm;
  const warnings = [
    'Chỉ mang tính tính toán tham khảo chế độ cắt. KHÔNG chạy chương trình CNC thực tế khi chưa kiểm tra giới hạn RPM trục chính, độ cứng vững gá kẹp, WCS (G54) và mô phỏng va chạm!',
  ];
  if (rpm > 24000) {
    warnings.push(
      `Tốc độ ${Math.round(rpm)} RPM vượt 24.000 RPM — kiểm tra giới hạn spindle thực tế của máy.`,
    );
  }
  return {
    diameterMm,
    vcMMin: vc,
    spindleRpm: rpm,
    flutes,
    chipLoadMm,
    feedRateMmMin,
    feedPerRevMm,
    warnings,
    steps: [
      `n = 1000 · V_c / (π · D) = ${rpm.toFixed(0)} RPM | V_c = π·D·n/1000 = ${vc.toFixed(2)} m/phút`,
      `Lượng chạy dao F = n · z · f_z = ${rpm.toFixed(0)} × ${flutes} × ${chipLoadMm} = ${feedRateMmMin.toFixed(1)} mm/phút`,
      `Bước tiến vòng f_n = z · f_z = ${feedPerRevMm.toFixed(3)} mm/vòng`,
    ],
    assumption:
      'Gia công phay thông thường (milling); cần giảm tốc độ cắt & chạy dao khi phay rãnh sâu hoặc vật liệu cứng.',
    reference: "Machinery's Handbook (31st Ed.); Sandvik Coromant Machining Formulas",
  };
}

/** 2. Tỷ số truyền Bánh răng / Pulley / Mô-men cơ bản */
export function calcMechRatio({
  driverSize,
  drivenSize,
  inputRpm = 1000,
  inputTorqueNm = 1,
  efficiencyPct = 95,
}) {
  if (
    !Number.isFinite(driverSize) ||
    !Number.isFinite(drivenSize) ||
    !Number.isFinite(inputRpm) ||
    !Number.isFinite(inputTorqueNm) ||
    !Number.isFinite(efficiencyPct) ||
    driverSize <= 0 ||
    drivenSize <= 0 ||
    inputRpm < 0 ||
    inputTorqueNm < 0 ||
    efficiencyPct <= 0 ||
    efficiencyPct > 100
  ) {
    return {
      error: 'Kích thước/số răng bánh chủ động & bị động phải > 0; hiệu suất trong (0, 100]%.',
    };
  }
  const ratio = drivenSize / driverSize;
  const outputRpm = inputRpm / ratio;
  const outputTorqueNm = inputTorqueNm * ratio * (efficiencyPct / 100);
  return {
    ratio,
    outputRpm,
    outputTorqueNm,
    steps: [
      `Tỷ số truyền i = Z_driven / Z_driver = ${drivenSize} / ${driverSize} = ${ratio.toFixed(4)}`,
      `Tốc độ ra n_out = ${inputRpm} / ${ratio.toFixed(4)} = ${outputRpm.toFixed(2)} RPM`,
      `Mô-men ra T_out = ${inputTorqueNm} × ${ratio.toFixed(4)} × ${efficiencyPct}% = ${outputTorqueNm.toFixed(3)} N·m`,
    ],
    assumption: 'Bỏ qua độ trượt dây đai và khe hở ăn khớp (backlash).',
    reference: "Shigley's Mechanical Engineering Design",
  };
}

/** 3. Chuyển đổi đơn vị cơ khí (Chiều dài, Lực, Áp suất) */
export function convertMechUnit(val, group, unit) {
  if (!Number.isFinite(val)) return { error: 'Nhập giá trị số hữu hạn.' };
  if (group === 'length') {
    const mm = unit === 'inch' ? val * 25.4 : unit === 'm' ? val * 1000 : val;
    return { mm, cm: mm / 10, m: mm / 1000, inch: mm / 25.4, mil: (mm / 25.4) * 1000 };
  }
  if (group === 'force') {
    const n = unit === 'kgf' ? val * 9.80665 : unit === 'lbf' ? val * 4.4482216 : val;
    return { N: n, kgf: n / 9.80665, lbf: n / 4.4482216 };
  }
  if (group === 'pressure') {
    const bar =
      unit === 'mpa'
        ? val * 10
        : unit === 'psi'
          ? val * 0.06894757
          : unit === 'kpa'
            ? val / 100
            : val;
    return { bar, kpa: bar * 100, mpa: bar / 10, psi: bar / 0.06894757 };
  }
  return { error: 'Nhóm đơn vị không hợp lệ.' };
}

export const GCODE_REFERENCE = [
  { code: 'G00', group: 'Di chuyển', desc: 'Chạy dao nhanh không cắt (Rapid positioning)' },
  {
    code: 'G01',
    group: 'Di chuyển',
    desc: 'Nội suy đường thẳng theo tốc độ F (Linear interpolation)',
  },
  {
    code: 'G02 / G03',
    group: 'Di chuyển',
    desc: 'Nội suy cung tròn cùng chiều kim đồng hồ (CW) / ngược chiều (CCW)',
  },
  {
    code: 'G04',
    group: 'Trễ',
    desc: 'Dừng tạm thời (Dwell, P tính theo ms hoặc s tùy hệ điều khiển)',
  },
  { code: 'G17 / G18 / G19', group: 'Mặt phẳng', desc: 'Chọn mặt phẳng nội suy XY / XZ / YZ' },
  { code: 'G20 / G21', group: 'Đơn vị', desc: 'Chọn hệ đơn vị Inch (G20) / Milimét (G21)' },
  { code: 'G28', group: 'Home', desc: 'Về gốc máy (Machine Home) qua điểm trung gian' },
  {
    code: 'G54 – G59',
    group: 'Tọa độ',
    desc: 'Chọn hệ tọa độ phôi (Work Coordinate System — WCS)',
  },
  {
    code: 'G90 / G91',
    group: 'Chế độ',
    desc: 'Tọa độ tuyệt đối (Absolute) / tương đối tăng dần (Incremental)',
  },
  {
    code: 'M00 / M01',
    group: 'Chương trình',
    desc: 'Dừng chương trình vô điều kiện / dừng tùy chọn',
  },
  {
    code: 'M03 / M04 / M05',
    group: 'Trục chính',
    desc: 'Quay trục chính thuận (CW) / nghịch (CCW) / Dừng trục chính',
  },
  { code: 'M06', group: 'Dao', desc: 'Thay dao tự động (Tool Change)' },
  { code: 'M08 / M09', group: 'Tưới nguội', desc: 'Bật / Tắt dung dịch làm mát (Coolant)' },
  { code: 'M30', group: 'Chương trình', desc: 'Kết thúc chương trình và quay về đầu' },
];
