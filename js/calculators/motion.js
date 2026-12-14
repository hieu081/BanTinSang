// js/calculators/motion.js — Servo & Motion Control Pro (3.2)
// Phân biệt rõ: Encoder PPR/CPR, Electronic Gear Ratio, Gearbox, Ball/Lead Screw, Belt, UNIT/DPOS (ZMotion), Motion Profile

/** 1. Encoder PPR / CPR / Quadrature & Độ phân giải góc */
export function calcEncoderPro({ ppr, quadMode = 4, rpm = 0 }) {
  if (
    !Number.isFinite(ppr) ||
    ppr <= 0 ||
    ![1, 2, 4].includes(Number(quadMode)) ||
    !Number.isFinite(rpm) ||
    rpm < 0
  ) {
    return { error: 'Nhập PPR > 0, chế độ quadrature (1x/2x/4x) và RPM ≥ 0.' };
  }
  const cpr = ppr * Number(quadMode);
  const pulsePerDeg = cpr / 360;
  const degPerPulse = 360 / cpr;
  const freqHz = (cpr * rpm) / 60;
  const warnings = [];
  if (freqHz > 200000) {
    warnings.push(
      `Tần số xung ${(freqHz / 1000).toFixed(1)} kHz (> 200 kHz): cần ngõ vào Differential Line Driver (RS-422) và Hardware Timer Encoder, tránh đọc bằng ngắt mềm!`,
    );
  }
  return {
    cpr,
    pulsePerRev: cpr,
    pulsePerDeg,
    degPerPulse,
    freqHz,
    warnings,
    steps: [
      `CPR = PPR × ${quadMode} = ${ppr} × ${quadMode} = ${cpr} xung/vòng`,
      `Độ phân giải góc = 360° / ${cpr} = ${degPerPulse.toFixed(5)} °/xung (${pulsePerDeg.toFixed(3)} xung/độ)`,
      `Tần số đếm tại ${rpm} RPM: f = CPR·RPM/60 = ${freqHz.toFixed(1)} Hz`,
    ],
    assumption: 'Encoder quang/từ kênh A-B lệch pha 90° lý tưởng.',
    reference: 'Omron E6B2 Technical Guide; US Digital Quadrature Basics',
  };
}

/** 2. Electronic Gear Ratio & Hộp số cơ khí (Gearbox) */
export function calcServoGearbox({
  encoderPpr = 10000,
  gearNum = 1,
  gearDen = 1,
  mechGearRatio = 1,
  efficiencyPct = 92,
  motorRpm = 3000,
  motorTorqueNm = 1.27,
}) {
  if (
    !Number.isFinite(encoderPpr) ||
    !Number.isFinite(gearNum) ||
    !Number.isFinite(gearDen) ||
    !Number.isFinite(mechGearRatio) ||
    !Number.isFinite(efficiencyPct) ||
    !Number.isFinite(motorRpm) ||
    !Number.isFinite(motorTorqueNm) ||
    encoderPpr <= 0 ||
    gearNum <= 0 ||
    gearDen <= 0 ||
    mechGearRatio <= 0 ||
    efficiencyPct <= 0 ||
    efficiencyPct > 100 ||
    motorRpm < 0 ||
    motorTorqueNm < 0
  ) {
    return {
      error:
        'Kiểm tra lại thông số encoder, tỷ số bánh răng điện tử, hộp số (> 0) và hiệu suất (0..100%].',
    };
  }
  // Xung lệnh cần để quay 1 vòng trục motor = encoderPpr * (gearDen / gearNum)
  const cmdPulsesPerMotorRev = encoderPpr * (gearDen / gearNum);
  const cmdPulsesPerOutputRev = cmdPulsesPerMotorRev * mechGearRatio;
  const outputRpm = motorRpm / mechGearRatio;
  const outputTorqueNm = motorTorqueNm * mechGearRatio * (efficiencyPct / 100);
  const cmdFreqHz = (cmdPulsesPerMotorRev * motorRpm) / 60;
  const warnings = [];
  if (cmdFreqHz > 500000) {
    warnings.push(
      `Tần số xung lệnh ${(cmdFreqHz / 1000).toFixed(1)} kHz vượt giới hạn ngõ vào xung thông thường (200–500 kHz) — cần tăng tử số Electronic Gear (N/M) hoặc dùng bus EtherCAT/CANopen.`,
    );
  }
  return {
    cmdPulsesPerMotorRev,
    cmdPulsesPerOutputRev,
    pulsePerOutputDeg: cmdPulsesPerOutputRev / 360,
    degPerCmdPulse: 360 / cmdPulsesPerOutputRev,
    outputRpm,
    outputTorqueNm,
    cmdFreqHz,
    warnings,
    steps: [
      `Xung lệnh / vòng trục Motor = P_enc × (M/N) = ${encoderPpr} × (${gearDen}/${gearNum}) = ${cmdPulsesPerMotorRev.toFixed(2)} xung`,
      `Xung lệnh / vòng trục Đầu ra = ${cmdPulsesPerMotorRev.toFixed(2)} × ${mechGearRatio} = ${cmdPulsesPerOutputRev.toFixed(2)} xung`,
      `Tốc độ đầu ra = ${motorRpm} / ${mechGearRatio} = ${outputRpm.toFixed(2)} RPM`,
      `Mô-men đầu ra = ${motorTorqueNm} × ${mechGearRatio} × ${efficiencyPct}% = ${outputTorqueNm.toFixed(3)} N·m`,
    ],
    assumption:
      'Quy ước bánh răng điện tử phổ biến (Panasonic/Mitsubishi/Delta): N_cmd × (N/M) = P_encoder.',
    reference: 'Panasonic MINAS A6 / Delta ASDA-B2 Servo Technical Manual',
  };
}

/** 3. Truyền động tuyến tính: Ball Screw, Lead Screw & Belt Drive */
export function calcLinearDrive({
  type = 'ballscrew',
  motorRpm = 1000,
  mechGearRatio = 1,
  leadMm = 5,
  pulleyTeeth = 20,
  beltPitchMm = 2,
  motorTorqueNm = 1.0,
  efficiencyPct = 90,
  frictionCoeff = 0.15,
  pitchDiameterMm = 12,
}) {
  if (
    !Number.isFinite(motorRpm) ||
    !Number.isFinite(mechGearRatio) ||
    !Number.isFinite(motorTorqueNm) ||
    !Number.isFinite(efficiencyPct) ||
    motorRpm < 0 ||
    mechGearRatio <= 0 ||
    motorTorqueNm < 0 ||
    efficiencyPct <= 0 ||
    efficiencyPct > 100
  ) {
    return { error: 'Thông số tốc độ, tỷ số truyền, mô-men hoặc hiệu suất không hợp lệ.' };
  }
  const eta = efficiencyPct / 100;
  const shaftRpm = motorRpm / mechGearRatio;
  const shaftTorqueNm = motorTorqueNm * mechGearRatio;
  let mmPerShaftRev;
  let thrustN;
  let selfLocking = null;
  const warnings = [];

  if (type === 'belt') {
    if (
      !Number.isFinite(pulleyTeeth) ||
      pulleyTeeth <= 0 ||
      !Number.isFinite(beltPitchMm) ||
      beltPitchMm <= 0
    ) {
      return { error: 'Số răng pulley và bước đai phải > 0.' };
    }
    mmPerShaftRev = pulleyTeeth * beltPitchMm;
    const pitchRadiusM = mmPerShaftRev / (2 * Math.PI) / 1000;
    thrustN = (shaftTorqueNm * eta) / pitchRadiusM;
  } else {
    if (!Number.isFinite(leadMm) || leadMm <= 0) {
      return { error: 'Bước tiến vitme (lead mm) phải > 0.' };
    }
    mmPerShaftRev = leadMm;
    const leadM = leadMm / 1000;
    thrustN = (2 * Math.PI * shaftTorqueNm * eta) / leadM;
    if (type === 'leadscrew') {
      if (
        Number.isFinite(pitchDiameterMm) &&
        pitchDiameterMm > 0 &&
        Number.isFinite(frictionCoeff) &&
        frictionCoeff > 0
      ) {
        const tanLambda = leadMm / (Math.PI * pitchDiameterMm);
        selfLocking = tanLambda < frictionCoeff;
        if (!selfLocking) {
          warnings.push(
            'Vitme trượt KHÔNG tự hãm (tan λ ≥ µ) — trục đứng Z bắt buộc phải có phanh điện từ!',
          );
        }
      }
    } else {
      selfLocking = false;
      warnings.push(
        'Vitme bi (Ball Screw) hiệu suất cao KHÔNG tự hãm — trục Z đứng bắt buộc có phanh giữ tải khi mất điện.',
      );
    }
  }

  const linearSpeedMmS = (shaftRpm * mmPerShaftRev) / 60;
  const linearSpeedMmMin = shaftRpm * mmPerShaftRev;

  return {
    type,
    mmPerShaftRev,
    shaftRpm,
    linearSpeedMmS,
    linearSpeedMmMin,
    thrustN,
    thrustKgf: thrustN / 9.80665,
    selfLocking,
    warnings,
    steps: [
      `Hành trình mỗi vòng trục truyền động: ${mmPerShaftRev.toFixed(3)} mm/vòng`,
      `Vận tốc tuyến tính: v = ${shaftRpm.toFixed(1)} × ${mmPerShaftRev.toFixed(2)} / 60 = ${linearSpeedMmS.toFixed(2)} mm/s`,
      `Lực đẩy lý thuyết: F = ${thrustN.toFixed(1)} N (${(thrustN / 9.80665).toFixed(2)} kgf)`,
    ],
    assumption:
      'Bỏ qua lực ma sát thanh trượt tuyến tính, lực quán tính gia tốc và biến dạng đàn hồi dây đai/vitme.',
    reference: 'THK / HIWIN Ballscrew Catalog; Gates PowerGrip GT2 Catalog',
  };
}

/**
 * 4. UNIT & DPOS Calculator (ZMotion / Motion Controller Convention)
 * Phân biệt tường minh:
 * - encoderPulsesPerMotorRev: xung encoder phản hồi
 * - electronicGearNum / electronicGearDen: tỷ số bánh răng điện tử (N/M)
 * - mechGearRatio: tỷ số hộp số cơ khí (i)
 * - unitsPerOutputRev: đơn vị người dùng trên 1 vòng đầu ra (360° cho trục xoay, hoặc lead mm cho trục thẳng)
 * - direction: +1 (CCW/thuận) hoặc -1 (CW/nghịch)
 * - homeOffset: giá trị tọa độ tại điểm Home (độ hoặc mm)
 */
export function calcUnitDpos({
  encoderPulsesPerMotorRev = 10000,
  electronicGearNum = 1,
  electronicGearDen = 1,
  mechGearRatio = 10,
  unitsPerOutputRev = 360,
  direction = 1,
  homeOffset = 0,
  commandPulses = 0,
  targetDpos = null,
  measuredActual = null,
  commandedDelta = null,
}) {
  if (
    !Number.isFinite(encoderPulsesPerMotorRev) ||
    !Number.isFinite(electronicGearNum) ||
    !Number.isFinite(electronicGearDen) ||
    !Number.isFinite(mechGearRatio) ||
    !Number.isFinite(unitsPerOutputRev) ||
    !Number.isFinite(homeOffset) ||
    !Number.isFinite(commandPulses) ||
    encoderPulsesPerMotorRev <= 0 ||
    electronicGearNum <= 0 ||
    electronicGearDen <= 0 ||
    mechGearRatio <= 0 ||
    unitsPerOutputRev <= 0 ||
    ![1, -1].includes(Number(direction))
  ) {
    return {
      error:
        'Kiểm tra lại thông số xung encoder, electronic gear, tỷ số truyền (> 0) và chiều quay (+1/-1).',
    };
  }

  const dir = Number(direction);
  const cmdPulsesPerMotorRev = encoderPulsesPerMotorRev * (electronicGearDen / electronicGearNum);
  const cmdPulsesPerOutputRev = cmdPulsesPerMotorRev * mechGearRatio;
  // Quy ước ZMotion: UNITS = số xung lệnh trên 1 đơn vị người dùng (mm hoặc độ)
  const unitsParam = cmdPulsesPerOutputRev / unitsPerOutputRev;
  const userUnitPerPulse = 1 / unitsParam;

  const dposFromPulses = homeOffset + dir * (commandPulses / unitsParam);
  const motorAngleDeg = (commandPulses / cmdPulsesPerMotorRev) * 360;
  const outputAngleDeg = (commandPulses / cmdPulsesPerOutputRev) * 360 * dir;

  const pulsesForTarget =
    targetDpos !== null && targetDpos !== '' && Number.isFinite(Number(targetDpos))
      ? dir * (Number(targetDpos) - homeOffset) * unitsParam
      : null;

  let calibrationFactor = null;
  let calibratedUnits = null;
  if (
    measuredActual !== null &&
    commandedDelta !== null &&
    Number.isFinite(Number(measuredActual)) &&
    Number.isFinite(Number(commandedDelta)) &&
    Number(measuredActual) > 0 &&
    Number(commandedDelta) > 0
  ) {
    // Nếu lệnh chạy 100mm nhưng đo thực tế được 99.5mm -> UNITS mới = UNITS cũ * (100 / 99.5)
    calibrationFactor = Number(commandedDelta) / Number(measuredActual);
    calibratedUnits = unitsParam * calibrationFactor;
  }

  return {
    cmdPulsesPerMotorRev,
    cmdPulsesPerOutputRev,
    unitsParam,
    dposPerDegree: unitsPerOutputRev === 360 ? unitsParam : cmdPulsesPerOutputRev / 360,
    userUnitPerPulse,
    dposFromPulses,
    motorAngleDeg,
    outputAngleDeg,
    pulsesForTarget,
    calibrationFactor,
    calibratedUnits,
    steps: [
      `1) Xung lệnh vào servo / vòng motor: P_cmd = ${encoderPulsesPerMotorRev} × (${electronicGearDen}/${electronicGearNum}) = ${cmdPulsesPerMotorRev.toFixed(2)}`,
      `2) Xung lệnh / vòng trục đầu ra (qua hộp số ${mechGearRatio}:1): ${cmdPulsesPerOutputRev.toFixed(2)} xung`,
      `3) Hệ số UNITS (ZMotion) = ${cmdPulsesPerOutputRev.toFixed(2)} / ${unitsPerOutputRev} = ${unitsParam.toFixed(4)} xung/đơn vị`,
      `4) DPOS ứng với ${commandPulses} xung (chiều ${dir > 0 ? '+1' : '-1'}, Home=${homeOffset}) = ${dposFromPulses.toFixed(4)}`,
      pulsesForTarget !== null
        ? `5) Số xung cần phát để tới DPOS=${targetDpos}: ${Math.round(pulsesForTarget)} xung`
        : null,
      calibratedUnits !== null
        ? `6) Hiệu chuẩn thực nghiệm: hệ số ${calibrationFactor.toFixed(6)} ⇒ UNITS_cal = ${calibratedUnits.toFixed(4)}`
        : null,
    ].filter(Boolean),
    assumption:
      'Theo quy ước ZMotion ZBasic (UNITS = xung/đơn vị, DPOS = vị trí mục tiêu theo đơn vị người dùng). Các hãng khác (Siemens, Beckhoff, Omron) có thể định nghĩa Scaling Factor đảo ngược — luôn đối chiếu tài liệu bộ điều khiển cụ thể.',
    reference: 'ZMotion ZBasic Programming Manual (UNITS / DPOS / MPOS)',
  };
}

/** 5. Chuyển đổi góc & tốc độ quay (Deg ↔ Rad, RPM ↔ rad/s) */
export function calcAngularConversions({ deg = null, rad = null, rpm = null, rads = null }) {
  const out = {};
  if (deg !== null && Number.isFinite(deg)) {
    out.deg = deg;
    out.rad = (deg * Math.PI) / 180;
  } else if (rad !== null && Number.isFinite(rad)) {
    out.rad = rad;
    out.deg = (rad * 180) / Math.PI;
  }
  if (rpm !== null && Number.isFinite(rpm)) {
    out.rpm = rpm;
    out.rads = (rpm * 2 * Math.PI) / 60;
  } else if (rads !== null && Number.isFinite(rads)) {
    out.rads = rads;
    out.rpm = (rads * 60) / (2 * Math.PI);
  }
  if (!Object.keys(out).length)
    return { error: 'Nhập ít nhất một giá trị góc hoặc vận tốc góc hợp lệ.' };
  return out;
}

/** 6. Quỹ đạo chuyển động hình thang cơ bản (Trapezoidal / Triangular Motion Profile) */
export function calcTrapezoidalProfile({ distance, vMax, accel }) {
  if (
    !Number.isFinite(distance) ||
    !Number.isFinite(vMax) ||
    !Number.isFinite(accel) ||
    distance <= 0 ||
    vMax <= 0 ||
    accel <= 0
  ) {
    return { error: 'Quãng đường (S), vận tốc tối đa (v_max) và gia tốc (a) phải > 0 hữu hạn.' };
  }
  const tAccFull = vMax / accel;
  const sAccFull = 0.5 * accel * tAccFull * tAccFull;
  if (2 * sAccFull >= distance) {
    // Quỹ đạo tam giác (chưa kịp đạt vMax đã phải giảm tốc)
    const tAcc = Math.sqrt(distance / accel);
    const vPeak = accel * tAcc;
    const tTotal = 2 * tAcc;
    return {
      shape: 'triangular',
      tAcc,
      tCruise: 0,
      tDec: tAcc,
      tTotal,
      vPeak,
      sAcc: distance / 2,
      sCruise: 0,
      steps: [
        `Quãng đường tăng+giảm tốc lý thuyết (${(2 * sAccFull).toFixed(2)}) ≥ S (${distance}) ⇒ Quỹ đạo TAM GIÁC`,
        `Vận tốc đỉnh đạt được: v_peak = √(a·S) = ${vPeak.toFixed(3)} đơn vị/s`,
        `t_acc = t_dec = ${tAcc.toFixed(4)} s ⇒ Tổng thời gian T = ${tTotal.toFixed(4)} s`,
      ],
      assumption:
        'Gia tốc đối xứng (a_acc = a_dec), vận tốc đầu/cuối = 0, bỏ qua giới hạn giật (jerk).',
      reference: 'Lynch & Park, Modern Robotics, Ch. 9',
    };
  }
  const sCruise = distance - 2 * sAccFull;
  const tCruise = sCruise / vMax;
  const tTotal = 2 * tAccFull + tCruise;
  return {
    shape: 'trapezoidal',
    tAcc: tAccFull,
    tCruise,
    tDec: tAccFull,
    tTotal,
    vPeak: vMax,
    sAcc: sAccFull,
    sCruise,
    steps: [
      `Quỹ đạo HÌNH THANG (đạt đủ v_max = ${vMax})`,
      `Tăng tốc: t_acc = v_max/a = ${tAccFull.toFixed(4)} s, s_acc = ${sAccFull.toFixed(3)}`,
      `Đều tốc: s_cruise = ${sCruise.toFixed(3)}, t_cruise = ${tCruise.toFixed(4)} s`,
      `Tổng thời gian: T = ${tTotal.toFixed(4)} s`,
    ],
    assumption: 'Gia tốc đối xứng (a_acc = a_dec), bỏ qua S-curve jerk.',
    reference: 'Lynch & Park, Modern Robotics, Ch. 9',
  };
}
