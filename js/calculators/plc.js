// js/calculators/plc.js — PLC & Automation Calculators (3.4)
// Analog Scaling (custom raw + presets), 0-10V, 4-20mA (NAMUR NE43), Timer/Counter/Scan, Base/Bit, Word/Endianness, Modbus CRC16, IEEE-754

export const PLC_RAW_PRESETS = {
  siemens_uni: { label: 'Siemens S7 Unipolar (0..27648)', rawMin: 0, rawMax: 27648 },
  siemens_bi: { label: 'Siemens S7 Bipolar (-27648..27648)', rawMin: -27648, rawMax: 27648 },
  mitsu_4000: { label: 'Mitsubishi / Omron (0..4000)', rawMin: 0, rawMax: 4000 },
  adc_12bit: { label: '12-bit chuẩn (0..4095)', rawMin: 0, rawMax: 4095 },
  adc_16bit: { label: '16-bit chuẩn (0..65535)', rawMin: 0, rawMax: 65535 },
  custom: { label: 'Tùy chỉnh (Custom)', rawMin: 0, rawMax: 10000 },
};

/** 1. Analog Scaling tổng quát (Raw ↔ Engineering Unit ↔ 0–10V / 4–20mA) */
export function calcAnalogScaling({
  rawVal,
  rawMin = 0,
  rawMax = 27648,
  engMin = 0,
  engMax = 100,
  signalType = '4-20mA',
}) {
  if (![rawVal, rawMin, rawMax, engMin, engMax].every(Number.isFinite) || rawMax === rawMin) {
    return { error: 'Dải Raw (rawMax ≠ rawMin), giá trị Raw và dải kỹ thuật phải hữu hạn.' };
  }
  const ratio = (rawVal - rawMin) / (rawMax - rawMin);
  const engVal = engMin + ratio * (engMax - engMin);
  const pct = ratio * 100;
  const warnings = [];
  let signalVal = null;
  let signalUnit = '';

  if (signalType === '4-20mA') {
    signalVal = 4 + ratio * 16;
    signalUnit = 'mA';
    if (signalVal < 3.6) {
      warnings.push(
        `CẢNH BÁO ĐỨT DÂY (NAMUR NE 43): Dòng ước tính ${signalVal.toFixed(2)} mA (< 3.6 mA) — kiểm tra cảm biến hoặc nguồn loop 24V!`,
      );
    } else if (signalVal > 20.5) {
      warnings.push(
        `QUÁ NGƯỠNG (NAMUR NE 43): Dòng ${signalVal.toFixed(2)} mA (> 20.5 mA) — cảm biến bão hòa hoặc lỗi ngắn mạch.`,
      );
    }
  } else if (signalType === '0-10V') {
    signalVal = ratio * 10;
    signalUnit = 'V';
    if (signalVal < -0.2 || signalVal > 10.5) {
      warnings.push(`Điện áp ${signalVal.toFixed(2)} V vượt ngoài dải 0–10V chuẩn.`);
    }
  }

  if (ratio < 0 || ratio > 1) {
    warnings.push(`Giá trị Raw (${rawVal}) nằm ngoài dải danh định [${rawMin}, ${rawMax}].`);
  }

  return {
    engVal,
    pct,
    ratio,
    signalVal,
    signalUnit,
    warnings,
    steps: [
      `Tỷ lệ chuẩn hóa: r = (${rawVal} - ${rawMin}) / (${rawMax} - ${rawMin}) = ${ratio.toFixed(6)} (${pct.toFixed(2)}%)`,
      `Giá trị kỹ thuật: Y = ${engMin} + r·(${engMax} - ${engMin}) = ${engVal.toFixed(4)}`,
      signalVal !== null
        ? `Tín hiệu vật lý tương ứng (${signalType}): ${signalVal.toFixed(3)} ${signalUnit}`
        : null,
    ].filter(Boolean),
    assumption:
      'Quan hệ tuyến tính hoàn hảo giữa tín hiệu đo, thanh ghi ADC/PLC và đại lượng kỹ thuật.',
    reference: 'Siemens S7-1200/1500 System Manual; NAMUR NE 43 (4–20mA diagnostics)',
  };
}

/** Chuyển đổi ngược: Giá trị kỹ thuật / 4–20mA / 0–10V → Raw */
export function calcEngToRaw({ engVal, engMin = 0, engMax = 100, rawMin = 0, rawMax = 27648 }) {
  if (![engVal, engMin, engMax, rawMin, rawMax].every(Number.isFinite) || engMax === engMin) {
    return { error: 'Dải kỹ thuật (engMax ≠ engMin) và dải Raw phải hữu hạn.' };
  }
  const ratio = (engVal - engMin) / (engMax - engMin);
  const rawVal = rawMin + ratio * (rawMax - rawMin);
  return { rawVal, rawInt: Math.round(rawVal), pct: ratio * 100 };
}

/** 2. PLC Timer / Counter / Scan Cycle Timing */
export function calcPlcTiming({ scanMs = 5, preset = 100, timebaseMs = 10, inputFreqHz = 0 }) {
  if (
    ![scanMs, preset, timebaseMs, inputFreqHz].every(Number.isFinite) ||
    scanMs <= 0 ||
    preset < 0 ||
    timebaseMs <= 0 ||
    inputFreqHz < 0
  ) {
    return { error: 'Chu kỳ quét (ms) và timebase phải > 0; preset và tần số phải ≥ 0.' };
  }
  const timerTotalMs = preset * timebaseMs;
  const maxStandardInputHz = 1000 / (2 * scanMs); // Nyquist: mỗi xung cần ít nhất 1 scan ON + 1 scan OFF
  const worstCaseLatencyMs = 2 * scanMs;
  const warnings = [];
  if (inputFreqHz > 0 && inputFreqHz > maxStandardInputHz) {
    warnings.push(
      `Tần số xung ${inputFreqHz} Hz vượt giới hạn ngõ vào thường (${maxStandardInputHz.toFixed(1)} Hz ở scan ${scanMs} ms) — BẮT BUỘC dùng bộ đếm tốc độ cao HSC (High-Speed Counter)!`,
    );
  }
  return {
    timerTotalMs,
    timerTotalS: timerTotalMs / 1000,
    maxStandardInputHz,
    worstCaseLatencyMs,
    warnings,
    steps: [
      `Thời gian Timer = Preset × Timebase = ${preset} × ${timebaseMs} ms = ${timerTotalMs} ms (${(timerTotalMs / 1000).toFixed(3)} s)`,
      `Tần số đếm tối đa ngõ vào thường = 1 / (2·T_scan) = ${maxStandardInputHz.toFixed(2)} Hz`,
      `Độ trễ phản hồi I/O xấu nhất (2 chu kỳ scan) ≈ ${worstCaseLatencyMs.toFixed(1)} ms`,
    ],
    assumption: 'Chu kỳ quét cố định không kể độ trễ lọc ngõ vào phần cứng (input filter delay).',
    reference: 'IEC 61131-3 PLC Programming Standard',
  };
}

/** 3. Chuyển đổi Hệ cơ số (Bin / Dec / Hex) & Bitwise Operations */
export function convertBaseAndBits({ rawStr, base = 10, bitWidth = 16 }) {
  const clean = String(rawStr || '')
    .trim()
    .replace(/^0[xXbB]/, '')
    .replace(/[_\s]/g, '');
  if (!clean) return { error: 'Nhập giá trị số cần chuyển đổi.' };
  const val = parseInt(clean, base);
  if (!Number.isFinite(val) || Number.isNaN(val)) {
    return { error: `Chuỗi "${rawStr}" không hợp lệ trong hệ cơ số ${base}.` };
  }
  const bits = [8, 16, 32].includes(Number(bitWidth)) ? Number(bitWidth) : 16;
  const mask = bits === 32 ? 0xffffffff : (1 << bits) - 1;
  const unsigned = (val & mask) >>> 0;
  const signBit = bits === 32 ? 0x80000000 : 1 << (bits - 1);
  const signed = (unsigned & signBit) !== 0 ? unsigned - Math.pow(2, bits) : unsigned;
  const binStr = unsigned.toString(2).padStart(bits, '0');
  const hexStr = unsigned
    .toString(16)
    .toUpperCase()
    .padStart(bits / 4, '0');
  return {
    unsigned,
    signed,
    hex: `0x${hexStr}`,
    bin: binStr,
    highByte: (unsigned >>> 8) & 0xff,
    lowByte: unsigned & 0xff,
    bits,
  };
}

/** 4. Word / DWord & Endianness Swap (ABCD, CDAB, BADC, DCBA) */
export function convertEndianness32(hex32Str) {
  const clean = String(hex32Str || '')
    .trim()
    .replace(/^0x/i, '')
    .replace(/\s+/g, '');
  if (!/^[0-9a-fA-F]{1,8}$/.test(clean)) {
    return { error: 'Nhập giá trị 32-bit Hex hợp lệ (tối đa 8 ký tự hex, VD: 42F6E979).' };
  }
  const padded = clean.padStart(8, '0').toUpperCase();
  const [A, B, C, D] = [
    padded.slice(0, 2),
    padded.slice(2, 4),
    padded.slice(4, 6),
    padded.slice(6, 8),
  ];
  const orders = {
    ABCD: `${A}${B}${C}${D}`, // Big Endian
    CDAB: `${C}${D}${A}${B}`, // Mid-Little (Word Swap — rất phổ biến trên Modbus)
    BADC: `${B}${A}${D}${C}`, // Mid-Big (Byte Swap)
    DCBA: `${D}${C}${B}${A}`, // Little Endian
  };
  const decodeHex = (h) => {
    const buf = new ArrayBuffer(4);
    const dv = new DataView(buf);
    dv.setUint32(0, parseInt(h, 16), false);
    return {
      hex: `0x${h}`,
      uint32: dv.getUint32(0, false),
      int32: dv.getInt32(0, false),
      float32: dv.getFloat32(0, false),
    };
  };
  return {
    ABCD: decodeHex(orders.ABCD),
    CDAB: decodeHex(orders.CDAB),
    BADC: decodeHex(orders.BADC),
    DCBA: decodeHex(orders.DCBA),
  };
}

/** 5. IEEE-754 Single Precision Float32 ↔ Hex + Breakdown (Sign, Exponent, Mantissa) */
export function float32ToIeee754(numVal) {
  const v = Number(numVal);
  if (Number.isNaN(v)) return { error: 'Nhập số thực hợp lệ.' };
  const buf = new ArrayBuffer(4);
  const dv = new DataView(buf);
  dv.setFloat32(0, v, false);
  const u32 = dv.getUint32(0, false);
  const hex = u32.toString(16).toUpperCase().padStart(8, '0');
  const bin = u32.toString(2).padStart(32, '0');
  return {
    float32: dv.getFloat32(0, false),
    hex: `0x${hex}`,
    wordHi: `0x${hex.slice(0, 4)}`,
    wordLo: `0x${hex.slice(4, 8)}`,
    bin,
    sign: bin[0],
    exponentBits: bin.slice(1, 9),
    exponentUnbiased: parseInt(bin.slice(1, 9), 2) - 127,
    mantissaBits: bin.slice(9),
  };
}

export function ieee754HexToFloat32(hexStr) {
  const clean = String(hexStr || '')
    .trim()
    .replace(/^0x/i, '')
    .replace(/\s+/g, '');
  if (!/^[0-9a-fA-F]{8}$/.test(clean)) {
    return { error: 'Nhập đúng 8 ký tự Hex 32-bit (VD: 41480000 = 12.5).' };
  }
  const buf = new ArrayBuffer(4);
  const dv = new DataView(buf);
  dv.setUint32(0, parseInt(clean, 16), false);
  return float32ToIeee754(dv.getFloat32(0, false));
}

/** 6. Modbus Register Address Calculator (Standard Modicon 5/6-digit ↔ Protocol Offset) */
export function calcModbusRegister(addressRaw) {
  const addr = Number(addressRaw);
  if (!Number.isInteger(addr) || addr < 0 || addr > 499999) {
    return {
      error: 'Địa chỉ Modbus phải là số nguyên không âm hợp lệ (VD: 40001, 400101, 30001).',
    };
  }
  let region, fcRead, fcWrite, offset;
  if (addr >= 400001) {
    region = 'Holding Register (4x, 6-digit)';
    fcRead = 'FC 03';
    fcWrite = 'FC 06 / FC 16';
    offset = addr - 400001;
  } else if (addr >= 300001) {
    region = 'Input Register (3x, 6-digit)';
    fcRead = 'FC 04';
    fcWrite = 'Chỉ đọc';
    offset = addr - 300001;
  } else if (addr >= 40001 && addr <= 49999) {
    region = 'Holding Register (4x, 5-digit)';
    fcRead = 'FC 03';
    fcWrite = 'FC 06 / FC 16';
    offset = addr - 40001;
  } else if (addr >= 30001 && addr <= 39999) {
    region = 'Input Register (3x, 5-digit)';
    fcRead = 'FC 04';
    fcWrite = 'Chỉ đọc';
    offset = addr - 30001;
  } else if (addr >= 10001 && addr <= 19999) {
    region = 'Discrete Input (1x)';
    fcRead = 'FC 02';
    fcWrite = 'Chỉ đọc';
    offset = addr - 10001;
  } else if (addr >= 1 && addr <= 9999) {
    region = 'Coil (0x)';
    fcRead = 'FC 01';
    fcWrite = 'FC 05 / FC 15';
    offset = addr - 1;
  } else {
    return { error: 'Địa chỉ không nằm trong dải Modicon 0x/1x/3x/4x tiêu chuẩn.' };
  }
  return {
    address: addr,
    region,
    fcRead,
    fcWrite,
    protocolOffsetDec: offset,
    protocolOffsetHex: `0x${offset.toString(16).toUpperCase().padStart(4, '0')}`,
  };
}

/** 7. Modbus RTU CRC-16 (Đa thức đảo 0xA001, Init 0xFFFF, truyền Lo trước Hi sau) */
export function calcModbusCrc16(hexFrameStr) {
  const tokens = String(hexFrameStr || '')
    .trim()
    .replace(/0x/gi, '')
    .split(/[\s,:-]+/)
    .filter(Boolean);
  let bytes;
  if (
    tokens.length === 1 &&
    tokens[0].length > 2 &&
    tokens[0].length % 2 === 0 &&
    /^[0-9a-fA-F]+$/.test(tokens[0])
  ) {
    bytes = [];
    for (let i = 0; i < tokens[0].length; i += 2) {
      bytes.push(parseInt(tokens[0].slice(i, i + 2), 16));
    }
  } else {
    if (!tokens.length || tokens.some((t) => !/^[0-9a-fA-F]{1,2}$/.test(t))) {
      return { error: 'Nhập chuỗi byte Hex hợp lệ (VD: 01 03 00 00 00 0A).' };
    }
    bytes = tokens.map((t) => parseInt(t, 16));
  }

  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b & 0xff;
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 0x0001) crc = (crc >>> 1) ^ 0xa001;
      else crc >>>= 1;
    }
  }
  const lo = crc & 0xff;
  const hi = (crc >>> 8) & 0xff;
  const hexByte = (n) => n.toString(16).toUpperCase().padStart(2, '0');
  const fullFrameHex = [...bytes.map(hexByte), hexByte(lo), hexByte(hi)].join(' ');

  return {
    crc,
    crcHex: `0x${crc.toString(16).toUpperCase().padStart(4, '0')}`,
    crcLoHex: hexByte(lo),
    crcHiHex: hexByte(hi),
    wireOrderHex: `${hexByte(lo)} ${hexByte(hi)}`,
    fullFrameHex,
    steps: [
      `Đầu vào (${bytes.length} byte): ${bytes.map(hexByte).join(' ')}`,
      `CRC-16 (poly 0xA001, init 0xFFFF) = 0x${crc.toString(16).toUpperCase().padStart(4, '0')}`,
      `Thứ tự truyền Modbus RTU (Low byte trước, High byte sau): ${hexByte(lo)} ${hexByte(hi)}`,
      `Khung hoàn chỉnh: ${fullFrameHex}`,
    ],
    assumption: 'Chuẩn Modbus RTU Serial Line V1.02 (không dùng cho Modbus TCP).',
    reference: 'Modbus over Serial Line Specification V1.02, Appendix B',
  };
}
