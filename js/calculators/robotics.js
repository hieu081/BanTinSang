// js/calculators/robotics.js — Động học Robot 2R & SCARA (FK, IK Elbow Up/Down, Jacobian, Singularity, Workspace, SE(2))

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function wrapDeg180(deg) {
  let a = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (a === -180) a = 180;
  return a;
}

/** 1. Forward Kinematics Robot 2R & SCARA + Analytic 2×2 Jacobian + Singularity Detection */
export function scaraFK({
  l1,
  l2,
  j1Deg,
  j2Deg,
  j3Mm = 0,
  offset1Deg = 0,
  offset2Deg = 0,
  z0Mm = 0,
  dir1 = 1,
  dir2 = 1,
  dir3 = -1,
  j1Min = -180,
  j1Max = 180,
  j2Min = -165,
  j2Max = 165,
  j3Min = 0,
  j3Max = 200,
  singularityEps = 0.05,
}) {
  if (
    !Number.isFinite(l1) ||
    !Number.isFinite(l2) ||
    !Number.isFinite(j1Deg) ||
    !Number.isFinite(j2Deg) ||
    !Number.isFinite(j3Mm) ||
    l1 <= 0 ||
    l2 <= 0
  ) {
    return { error: 'Chiều dài thanh L1, L2 phải > 0 và các góc khớp phải hữu hạn.' };
  }

  const d1 = Number(dir1) === -1 ? -1 : 1;
  const d2 = Number(dir2) === -1 ? -1 : 1;
  const d3 = Number(dir3) === 1 ? 1 : -1;

  // Quy ước: góc hình học chuẩn θ_k = d_k * (J_k + offset_k)
  const theta1Deg = d1 * (j1Deg + (Number(offset1Deg) || 0));
  const theta2Deg = d2 * (j2Deg + (Number(offset2Deg) || 0));
  const t1 = theta1Deg * DEG2RAD;
  const t2 = theta2Deg * DEG2RAD;
  const t12 = t1 + t2;

  const elbowX = l1 * Math.cos(t1);
  const elbowY = l1 * Math.sin(t1);
  const x = elbowX + l2 * Math.cos(t12);
  const y = elbowY + l2 * Math.sin(t12);
  const z = (Number(z0Mm) || 0) + d3 * j3Mm;
  const r = Math.hypot(x, y);

  // 2x2 Analytic Jacobian J = d[x, y]/d[t1, t2]
  const j11 = -l1 * Math.sin(t1) - l2 * Math.sin(t12);
  const j12 = -l2 * Math.sin(t12);
  const j21 = l1 * Math.cos(t1) + l2 * Math.cos(t12);
  const j22 = l2 * Math.cos(t12);
  const detJ = l1 * l2 * Math.sin(t2);
  const sinT2Abs = Math.abs(Math.sin(t2));
  const isSingular = sinT2Abs < singularityEps;
  const singularityType = isSingular
    ? Math.cos(t2) >= 0
      ? 'outer_boundary'
      : 'inner_folded'
    : 'none';

  // Kiểm tra giới hạn khớp
  const limitViolations = [];
  if (j1Deg < j1Min || j1Deg > j1Max)
    limitViolations.push(`J1 (${j1Deg.toFixed(1)}°) vượt giới hạn [${j1Min}°, ${j1Max}°]`);
  if (j2Deg < j2Min || j2Deg > j2Max)
    limitViolations.push(`J2 (${j2Deg.toFixed(1)}°) vượt giới hạn [${j2Min}°, ${j2Max}°]`);
  if (j3Mm < j3Min || j3Mm > j3Max)
    limitViolations.push(`J3 (${j3Mm.toFixed(1)} mm) vượt hành trình [${j3Min}, ${j3Max}] mm`);

  const warnings = [...limitViolations];
  if (isSingular) {
    warnings.push(
      singularityType === 'outer_boundary'
        ? 'KỲ DỊ BIÊN NGOÀI (θ2 ≈ 0°): Cánh tay duỗi thẳng, det(J) ≈ 0, mất bậc tự do hướng kính!'
        : 'KỲ DỊ GẬP TRONG (θ2 ≈ ±180°): Cánh tay gập sát trục gốc, det(J) ≈ 0!',
    );
  }

  return {
    x,
    y,
    z,
    r,
    elbowX,
    elbowY,
    theta1Deg,
    theta2Deg,
    rMin: Math.abs(l1 - l2),
    rMax: l1 + l2,
    jacobian: [
      [j11, j12],
      [j21, j22],
    ],
    detJ,
    manipulability: Math.abs(detJ),
    isSingular,
    singularityType,
    withinLimits: limitViolations.length === 0,
    limitViolations,
    warnings,
    steps: [
      `θ1 = ${d1 > 0 ? '+' : '-'}(${j1Deg}° + ${offset1Deg}°) = ${theta1Deg.toFixed(3)}°; θ2 = ${theta2Deg.toFixed(3)}°`,
      `Khớp khuỷu E = (${elbowX.toFixed(2)}, ${elbowY.toFixed(2)}) mm`,
      `TCP = (${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)}) mm · Khoảng cách gốc r = ${r.toFixed(3)} mm`,
      `det(J) = L1·L2·sin(θ2) = ${detJ.toFixed(2)} mm² (${isSingular ? 'KỲ DỊ!' : 'Bình thường'})`,
    ],
    assumption: 'Robot phẳng 2R / SCARA 4 bậc tự do chuẩn (Z vuông góc mặt phẳng XY).',
    reference:
      'John J. Craig, Introduction to Robotics (4th Ed.); Spong, Robot Modeling and Control',
  };
}

/** 2. Inverse Kinematics Robot 2R & SCARA — Trả về ĐẦY ĐỦ 2 nhánh Elbow-Down & Elbow-Up + Reachability + Joint Limits */
export function scaraIK({
  l1,
  l2,
  x,
  y,
  z = 0,
  offset1Deg = 0,
  offset2Deg = 0,
  z0Mm = 0,
  dir1 = 1,
  dir2 = 1,
  dir3 = -1,
  j1Min = -180,
  j1Max = 180,
  j2Min = -165,
  j2Max = 165,
  j3Min = 0,
  j3Max = 200,
  singularityEps = 0.05,
}) {
  if (
    !Number.isFinite(l1) ||
    !Number.isFinite(l2) ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z) ||
    l1 <= 0 ||
    l2 <= 0
  ) {
    return { error: 'L1, L2 phải > 0 và tọa độ mục tiêu (X, Y, Z) phải hữu hạn.' };
  }

  const rMin = Math.abs(l1 - l2);
  const rMax = l1 + l2;
  const r = Math.hypot(x, y);
  const eps = 1e-7;

  if (r > rMax + eps || r < rMin - eps) {
    return {
      reachable: false,
      r,
      rMin,
      rMax,
      error: `Điểm mục tiêu (${x}, ${y}) nằm NGOÀI không gian làm việc! Khoảng cách r = ${r.toFixed(2)} mm không thuộc [${rMin.toFixed(2)}, ${rMax.toFixed(2)}] mm.`,
      solutions: [],
    };
  }

  const d1 = Number(dir1) === -1 ? -1 : 1;
  const d2 = Number(dir2) === -1 ? -1 : 1;
  const d3 = Number(dir3) === 1 ? 1 : -1;

  // Kẹp cos(θ2) vào [-1, 1] chống sai số dấu phẩy động tại biên
  const rawCos = (x * x + y * y - l1 * l1 - l2 * l2) / (2 * l1 * l2);
  const cosT2 = Math.max(-1, Math.min(1, rawCos));
  const t2Mag = Math.acos(cosT2);

  const buildBranch = (name, sign) => {
    const t2 = sign * t2Mag;
    const k1 = l1 + l2 * Math.cos(t2);
    const k2 = l2 * Math.sin(t2);
    // Xử lý đặc biệt khi r ≈ 0 và L1 == L2 (vô số nghiệm θ1)
    const t1 = r < 1e-9 ? 0 : Math.atan2(y, x) - Math.atan2(k2, k1);

    const theta1Deg = wrapDeg180(t1 * RAD2DEG);
    const theta2Deg = wrapDeg180(t2 * RAD2DEG);

    // Đảo ngược từ θ_k = d_k * (J_k + offset_k) -> J_k = d_k * θ_k - offset_k
    const j1Deg = wrapDeg180(d1 * theta1Deg - (Number(offset1Deg) || 0));
    const j2Deg = wrapDeg180(d2 * theta2Deg - (Number(offset2Deg) || 0));
    const j3Mm = d3 * (z - (Number(z0Mm) || 0));

    const limitViolations = [];
    if (j1Deg < j1Min || j1Deg > j1Max)
      limitViolations.push(`J1=${j1Deg.toFixed(1)}° ngoài [${j1Min}°, ${j1Max}°]`);
    if (j2Deg < j2Min || j2Deg > j2Max)
      limitViolations.push(`J2=${j2Deg.toFixed(1)}° ngoài [${j2Min}°, ${j2Max}°]`);
    if (j3Mm < j3Min || j3Mm > j3Max)
      limitViolations.push(`J3=${j3Mm.toFixed(1)} mm ngoài [${j3Min}, ${j3Max}]`);

    const detJ = l1 * l2 * Math.sin(t2);
    const isSingular = Math.abs(Math.sin(t2)) < singularityEps;

    return {
      branch: name,
      j1Deg,
      j2Deg,
      j3Mm,
      theta1Deg,
      theta2Deg,
      elbowX: l1 * Math.cos(t1),
      elbowY: l1 * Math.sin(t1),
      detJ,
      isSingular,
      withinLimits: limitViolations.length === 0,
      limitViolations,
    };
  };

  const elbowDown = buildBranch('elbow_down', +1);
  const elbowUp = buildBranch('elbow_up', -1);
  const solutions = [elbowDown, elbowUp];
  const validSolutions = solutions.filter((s) => s.withinLimits);

  const warnings = [];
  if (elbowDown.isSingular) {
    warnings.push(
      'Điểm đích nằm rất gần vùng KỲ DỊ (|sin θ2| ≈ 0) — hai nhánh nghiệm gần trùng nhau, vận tốc khớp có thể tăng vọt!',
    );
  }
  if (!validSolutions.length) {
    warnings.push(
      'Điểm nằm trong vùng với hình học nhưng CẢ 2 nhánh nghiệm đều vi phạm giới hạn khớp (Joint Limits)!',
    );
  }

  return {
    reachable: true,
    r,
    rMin,
    rMax,
    elbowDown,
    elbowUp,
    solutions,
    validCount: validSolutions.length,
    warnings,
    steps: [
      `r = √(${x}² + ${y}²) = ${r.toFixed(3)} mm ∈ [${rMin.toFixed(2)}, ${rMax.toFixed(2)}] mm (Tới được)`,
      `cos(θ2) = (r² - L1² - L2²) / (2·L1·L2) = ${cosT2.toFixed(5)} ⇒ |θ2| = ${(t2Mag * RAD2DEG).toFixed(3)}°`,
      `Nhánh Elbow-Down: J1 = ${elbowDown.j1Deg.toFixed(3)}°, J2 = ${elbowDown.j2Deg.toFixed(3)}°, J3 = ${elbowDown.j3Mm.toFixed(2)} mm (${elbowDown.withinLimits ? 'Hợp lệ' : 'Vượt giới hạn'})`,
      `Nhánh Elbow-Up:   J1 = ${elbowUp.j1Deg.toFixed(3)}°, J2 = ${elbowUp.j2Deg.toFixed(3)}°, J3 = ${elbowUp.j3Mm.toFixed(2)} mm (${elbowUp.withinLimits ? 'Hợp lệ' : 'Vượt giới hạn'})`,
    ],
    assumption: 'Giải tích kín (Closed-form analytical IK) cho cánh tay phẳng 2R / SCARA.',
    reference: 'John J. Craig, Introduction to Robotics, Ch. 4',
  };
}

/** 3. Biến đổi tọa độ phẳng SE(2) (Base ↔ Frame / Tool Offset) */
export function transform2D({ x, y, tx = 0, ty = 0, rotDeg = 0, inverse = false }) {
  if (![x, y, tx, ty, rotDeg].every(Number.isFinite)) {
    return { error: 'Các tham số tọa độ và góc quay phải hữu hạn.' };
  }
  const rad = rotDeg * DEG2RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  if (!inverse) {
    // p_base = R(rot) * p_local + t
    const xOut = c * x - s * y + tx;
    const yOut = s * x + c * y + ty;
    return { x: xOut, y: yOut, mode: 'local_to_base' };
  }
  // p_local = R^T * (p_base - t)
  const dx = x - tx;
  const dy = y - ty;
  return { x: c * dx + s * dy, y: -s * dx + c * dy, mode: 'base_to_local' };
}
