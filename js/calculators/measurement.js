// js/calculators/measurement.js — Measurement, Experimental Statistics & Linear Regression (3.6)
// Phân biệt rõ Sample StdDev (n-1) vs Population StdDev (n), và Accuracy vs Precision vs Repeatability vs Resolution

/** Parse bảng dữ liệu dán từ Excel / CSV (1 cột giá trị hoặc 2 cột X, Y) */
export function parseTabularData(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows = [];
  for (const line of lines) {
    // Tách theo tab, dấu chấm phẩy, dấu phẩy hoặc khoảng trắng
    const parts = line.includes('\t')
      ? line.split('\t')
      : line.includes(';')
        ? line.split(';')
        : line.includes(',')
          ? line.split(',')
          : line.split(/\s+/);
    const nums = parts.map((p) => Number(p.trim())).filter((n) => Number.isFinite(n));
    if (nums.length > 0) rows.push(nums);
  }
  return rows;
}

/** 1. Thống kê một biến (Mean, Median, Sample StdDev s, Population StdDev σ, Repeatability, Error vs Reference) */
export function calcStatistics(values, { referenceValue = null } = {}) {
  const arr = (Array.isArray(values) ? values.map(Number) : parseTabularData(values).flat()).filter(
    (v) => Number.isFinite(v),
  );
  const n = arr.length;
  if (n === 0) return { error: 'Nhập ít nhất 1 giá trị đo số học hợp lệ.' };

  const sorted = [...arr].sort((a, b) => a - b);
  const sum = arr.reduce((s, x) => s + x, 0);
  const mean = sum / n;
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const min = sorted[0];
  const max = sorted[n - 1];
  const range = max - min;

  const sqDiffSum = arr.reduce((s, x) => s + Math.pow(x - mean, 2), 0);
  const popVariance = sqDiffSum / n;
  const popStdDev = Math.sqrt(popVariance);
  const sampleVariance = n > 1 ? sqDiffSum / (n - 1) : null;
  const sampleStdDev = sampleVariance !== null ? Math.sqrt(sampleVariance) : null;
  const sem = sampleStdDev !== null ? sampleStdDev / Math.sqrt(n) : null;
  const repeatability3s = sampleStdDev !== null ? 3 * sampleStdDev : null;

  let refMetrics = null;
  if (referenceValue !== null && referenceValue !== '' && Number.isFinite(Number(referenceValue))) {
    const ref = Number(referenceValue);
    const absErr = mean - ref;
    const relErrPct = ref !== 0 ? (Math.abs(absErr) / Math.abs(ref)) * 100 : null;
    const mae = arr.reduce((s, x) => s + Math.abs(x - ref), 0) / n;
    const rmse = Math.sqrt(arr.reduce((s, x) => s + Math.pow(x - ref, 2), 0) / n);
    const calFactor = mean !== 0 ? ref / mean : null;
    refMetrics = { reference: ref, absErr, relErrPct, mae, rmse, calFactor };
  }

  return {
    n,
    mean,
    median,
    min,
    max,
    range,
    sampleStdDev,
    popStdDev,
    sem,
    repeatability3s,
    refMetrics,
    steps: [
      `Số mẫu n = ${n}; Trung bình (Mean) = ${mean.toPrecision(6)}; Trung vị (Median) = ${median.toPrecision(6)}`,
      sampleStdDev !== null
        ? `Độ lệch chuẩn MẪU s (Bessel n-1) = ${sampleStdDev.toPrecision(5)} | Độ lệch chuẩn TỔNG THỂ σ (n) = ${popStdDev.toPrecision(5)}`
        : `Độ lệch chuẩn TỔNG THỂ σ (n=1) = 0 (cần n ≥ 2 để tính s mẫu)`,
      repeatability3s !== null
        ? `Độ lặp lại (±3s) = ±${repeatability3s.toPrecision(4)} · Biên độ Range = ${range.toPrecision(5)}`
        : null,
      refMetrics
        ? `So với giá trị chuẩn (${refMetrics.reference}): Sai số tuyệt đối (Bias) = ${refMetrics.absErr.toPrecision(4)}, MAE = ${refMetrics.mae.toPrecision(4)}, RMSE = ${refMetrics.rmse.toPrecision(4)}`
        : null,
    ].filter(Boolean),
    assumption:
      'Lưu ý chuẩn JCGM 200 (VIM): Accuracy (độ đúng so với chuẩn) ≠ Precision (độ chụm giữa các lần đo) ≠ Repeatability (độ lặp lại cùng điều kiện) ≠ Resolution (bước chia nhỏ nhất thiết bị).',
    reference: 'JCGM 200:2012 (VIM); ISO 5725-1; Montgomery, Applied Statistics for Engineers',
  };
}

/** 2. Hồi quy tuyến tính OLS (y = m·x + b), R², MAE, RMSE, Calibration Factor & Residual Analysis */
export function calcLinearRegression(pairs) {
  const pts = Array.isArray(pairs)
    ? pairs.map((p) =>
        Array.isArray(p)
          ? { x: Number(p[0]), y: Number(p[1]) }
          : { x: Number(p.x), y: Number(p.y) },
      )
    : parseTabularData(pairs)
        .filter((r) => r.length >= 2)
        .map((r) => ({ x: r[0], y: r[1] }));

  const valid = pts.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = valid.length;
  if (n < 2) return { error: 'Cần ít nhất 2 cặp điểm (x, y) hợp lệ để tính hồi quy tuyến tính.' };

  const meanX = valid.reduce((s, p) => s + p.x, 0) / n;
  const meanY = valid.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of valid) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0)
    return { error: 'Toàn bộ giá trị X bằng nhau (S_xx = 0) — không thể xác định hệ số góc.' };

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const residuals = valid.map((p) => {
    const yPred = slope * p.x + intercept;
    const res = p.y - yPred;
    return { x: p.x, y: p.y, yPred, residual: res };
  });

  const ssRes = residuals.reduce((s, r) => s + r.residual * r.residual, 0);
  const r2 = syy === 0 ? (ssRes === 0 ? 1 : 0) : 1 - ssRes / syy;
  const mae = residuals.reduce((s, r) => s + Math.abs(r.residual), 0) / n;
  const rmse = Math.sqrt(ssRes / n);
  const maxAbsResidual = Math.max(...residuals.map((r) => Math.abs(r.residual)));

  return {
    n,
    slope,
    intercept,
    r2,
    mae,
    rmse,
    maxAbsResidual,
    residuals,
    equation: `y = ${slope.toPrecision(5)}·x ${intercept >= 0 ? '+' : '-'} ${Math.abs(intercept).toPrecision(5)}`,
    steps: [
      `Phương trình hồi quy OLS: y = ${slope.toPrecision(5)}·x ${intercept >= 0 ? '+' : '-'} ${Math.abs(intercept).toPrecision(5)}`,
      `Hệ số xác định R² = ${r2.toFixed(6)}`,
      `MAE = ${mae.toPrecision(5)} | RMSE = ${rmse.toPrecision(5)} | Max |Residual| = ${maxAbsResidual.toPrecision(5)}`,
    ],
    assumption:
      'Bình phương tối thiểu thông thường (OLS), giả thiết nhiễu đo phân bố độc lập trên trục Y.',
    reference: 'Montgomery & Runger, Applied Statistics and Probability for Engineers',
  };
}

/** 3. So sánh chuỗi đo thực nghiệm với giá trị dự đoán/chuẩn (MAE, RMSE, Max Error) */
export function calcPairwiseError(actualArr, refArr) {
  if (
    !Array.isArray(actualArr) ||
    !Array.isArray(refArr) ||
    actualArr.length !== refArr.length ||
    !actualArr.length
  ) {
    return { error: 'Hai mảng giá trị thực tế và giá trị chuẩn phải cùng độ dài > 0.' };
  }
  const n = actualArr.length;
  let absSum = 0;
  let sqSum = 0;
  let maxAbs = 0;
  let relSum = 0;
  let relCount = 0;
  for (let i = 0; i < n; i++) {
    const a = Number(actualArr[i]);
    const r = Number(refArr[i]);
    if (!Number.isFinite(a) || !Number.isFinite(r))
      return { error: 'Chứa giá trị không phải số hữu hạn.' };
    const e = Math.abs(a - r);
    absSum += e;
    sqSum += e * e;
    if (e > maxAbs) maxAbs = e;
    if (r !== 0) {
      relSum += (e / Math.abs(r)) * 100;
      relCount++;
    }
  }
  return {
    n,
    mae: absSum / n,
    rmse: Math.sqrt(sqSum / n),
    maxAbsError: maxAbs,
    meanRelErrorPct: relCount ? relSum / relCount : null,
  };
}

export function regressionToCsv(regResult) {
  if (!regResult?.residuals?.length) return '';
  const head = 'x,y_actual,y_predicted,residual';
  const rows = regResult.residuals.map(
    (r) => `${r.x},${r.y},${r.yPred.toFixed(6)},${r.residual.toFixed(6)}`,
  );
  return [head, ...rows].join('\n');
}
