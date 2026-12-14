// js/calculators/embedded.js — Embedded Systems Calculators (3.8): STM32 Timer/APB, UART Baud, I2C, SPI, Register Bits, ESP32 LEDC

/** 1. STM32 Timer Calculator (hỗ trợ APB Prescaler ×2 rule, 16-bit/32-bit, Duty Cycle CCR) */
export function calcStm32Timer({
  pclkMhz = 36,
  apbPrescaler = 2,
  targetHz = 20000,
  dutyPct = 50,
  is32Bit = false,
}) {
  if (
    !Number.isFinite(pclkMhz) ||
    pclkMhz <= 0 ||
    !Number.isFinite(targetHz) ||
    targetHz <= 0 ||
    !Number.isFinite(dutyPct) ||
    dutyPct < 0 ||
    dutyPct > 100 ||
    ![1, 2, 4, 8, 16].includes(Number(apbPrescaler))
  ) {
    return {
      error: 'Nhập PCLK (MHz) > 0, APB Prescaler ∈ {1,2,4,8,16}, f_PWM > 0 và Duty ∈ [0, 100]%.',
    };
  }
  // Quy tắc STM32F1/F4/L4/H7: nếu APB prescaler != 1 thì Timer Clock = 2 * PCLKx
  const timClkMhz = Number(apbPrescaler) === 1 ? pclkMhz : pclkMhz * 2;
  const fTim = timClkMhz * 1e6;
  const totalTicks = fTim / targetHz;
  if (totalTicks < 2) return { error: 'Tần số mục tiêu quá cao so với xung nhịp Timer.' };

  const maxArrPlus1 = is32Bit ? 4294967296 : 65536;
  const minPscPlus1 = Math.max(1, Math.ceil(totalTicks / maxArrPlus1));
  if (minPscPlus1 > 65536) return { error: 'Tần số quá thấp cho thanh ghi PSC 16-bit.' };

  let best = null;
  const searchEnd = Math.min(65536, minPscPlus1 + 2500);
  for (let p1 = minPscPlus1; p1 <= searchEnd; p1++) {
    const a1 = Math.round(totalTicks / p1);
    if (a1 < 2 || a1 > maxArrPlus1) continue;
    const fActual = fTim / (p1 * a1);
    const errPct = (Math.abs(fActual - targetHz) / targetHz) * 100;
    if (!best || errPct < best.errPct - 1e-9) {
      const arr = a1 - 1;
      const ccr = Math.round((a1 * dutyPct) / 100);
      best = {
        timClkMhz,
        psc: p1 - 1,
        arr,
        ccr: Math.min(arr + 1, ccr),
        fActual,
        actualDutyPct: (Math.min(arr + 1, ccr) / a1) * 100,
        errPct,
        resBits: Math.log2(a1),
      };
      if (errPct < 1e-6) break;
    }
  }
  if (!best) return { error: 'Không tìm được cặp PSC/ARR phù hợp.' };
  return {
    ...best,
    steps: [
      `APB Prescaler = /${apbPrescaler} ⇒ f_TIM_CLK = ${Number(apbPrescaler) === 1 ? '1 × PCLK' : '2 × PCLK'} = ${timClkMhz} MHz`,
      `PSC = ${best.psc} (chia ${best.psc + 1}), ARR = ${best.arr} (chu kỳ ${best.arr + 1} tick)`,
      `f_actual = ${best.fActual.toFixed(3)} Hz (sai số ${best.errPct.toFixed(4)}%) · Độ phân giải ≈ ${best.resBits.toFixed(1)} bit`,
      `CCR cho Duty ${dutyPct}% = ${best.ccr} (Duty thực tế: ${best.actualDutyPct.toFixed(2)}%)`,
    ],
    assumption:
      'Quy tắc nhân đôi clock timer STM32 (khi APB prescaler ≠ 1). Luôn đối chiếu Clock Tree dòng MCU cụ thể trong Reference Manual / STM32CubeMX.',
    reference: 'ST RM0008 (STM32F103) / RM0090 (STM32F4) — Clock Tree & General-Purpose Timers',
  };
}

/** 2. UART Baud Rate & Sai số xung nhịp (Oversampling 16× / 8×) */
export function calcUartBaud({ periphClkMhz = 72, baudRate = 115200, oversampling = 16 }) {
  if (
    !Number.isFinite(periphClkMhz) ||
    periphClkMhz <= 0 ||
    !Number.isFinite(baudRate) ||
    baudRate <= 0 ||
    ![8, 16].includes(Number(oversampling))
  ) {
    return { error: 'Nhập xung nhịp ngoại vi (MHz) > 0, baud > 0 và oversampling 16× hoặc 8×.' };
  }
  const fClk = periphClkMhz * 1e6;
  const usartDivExact = fClk / (oversampling * baudRate);
  const brrVal = Math.max(1, Math.round(fClk / baudRate)); // STM32 fractional BRR (oversampling 16)
  const actualBaud = fClk / brrVal;
  const errPct = ((actualBaud - baudRate) / baudRate) * 100;
  const warnings = [];
  if (Math.abs(errPct) > 2) {
    warnings.push(
      `Sai số Baud ${errPct.toFixed(2)}% vượt ngưỡng an toàn ±2% — dễ phát sinh lỗi Framing Error!`,
    );
  }
  return {
    usartDivExact,
    brrHex: `0x${brrVal.toString(16).toUpperCase()}`,
    actualBaud,
    errPct,
    frameTimeUs: (10 / actualBaud) * 1e6, // 8N1 = 10 bit/byte
    warnings,
    steps: [
      `USARTDIV lý tưởng (${oversampling}×) = f_CLK / (${oversampling}·Baud) = ${usartDivExact.toFixed(4)}`,
      `Thanh ghi BRR ≈ 0x${brrVal.toString(16).toUpperCase()} (${brrVal}) ⇒ Baud thực = ${actualBaud.toFixed(1)} bps (sai số ${errPct.toFixed(3)}%)`,
      `Thời gian truyền 1 byte (8N1 = 10 bit): ${((10 / actualBaud) * 1e6).toFixed(2)} µs`,
    ],
    assumption: 'Cấu hình khung truyền chuẩn 8N1 (1 start, 8 data, 1 stop) với thạch anh ổn định.',
    reference: 'ST RM0008 / RM0090 — USART Fractional Baud Rate Generation',
  };
}

/** 3. I2C Address Converter (7-bit ↔ 8-bit Write/Read) */
export function calcI2cAddress(hexOrDec) {
  const clean = String(hexOrDec || '').trim();
  if (!clean) return { error: 'Nhập địa chỉ I2C 7-bit (VD: 0x3C, 0x68, 0x48).' };
  const val = /^0x/i.test(clean) ? parseInt(clean.slice(2), 16) : parseInt(clean, 16);
  if (!Number.isInteger(val) || val < 0 || val > 0x7f) {
    return { error: 'Địa chỉ I2C 7-bit phải nằm trong khoảng 0x00 .. 0x7F (0 .. 127).' };
  }
  const write8 = (val << 1) & 0xfe;
  const read8 = write8 | 1;
  const reserved = val <= 0x07 || val >= 0x78;
  const warnings = reserved
    ? [
        `Địa chỉ 0x${val.toString(16).toUpperCase().padStart(2, '0')} thuộc vùng DÀNH RIÊNG (Reserved) theo chuẩn NXP UM10204!`,
      ]
    : [];
  const hex2 = (n) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;
  return {
    addr7Hex: hex2(val),
    addr7Dec: val,
    write8Hex: hex2(write8),
    read8Hex: hex2(read8),
    bin7: val.toString(2).padStart(7, '0'),
    reserved,
    warnings,
    steps: [
      `Địa chỉ 7-bit (Arduino Wire / Linux i2cdetect): ${hex2(val)} (${val})`,
      `Byte Ghi 8-bit (STM32 HAL I2C): (${hex2(val)} << 1) | 0 = ${hex2(write8)}`,
      `Byte Đọc 8-bit: (${hex2(val)} << 1) | 1 = ${hex2(read8)}`,
    ],
    assumption:
      'Chuẩn I2C 7-bit addressing (NXP UM10204). Lưu ý STM32 HAL yêu cầu truyền địa chỉ đã dịch trái 1 bit (8-bit)!',
    reference: 'NXP UM10204 — I2C-bus Specification and User Manual',
  };
}

/** 4. SPI Clock Divider & Throughput */
export function calcSpiClock({ pclkMhz = 42, prescaler = 4 }) {
  const validDivs = [2, 4, 8, 16, 32, 64, 128, 256];
  if (!Number.isFinite(pclkMhz) || pclkMhz <= 0 || !validDivs.includes(Number(prescaler))) {
    return { error: 'PCLK > 0 MHz và Prescaler SPI phải thuộc {2, 4, 8, 16, 32, 64, 128, 256}.' };
  }
  const sckMhz = pclkMhz / Number(prescaler);
  const bitTimeNs = 1000 / sckMhz;
  const maxBytesPerSec = (sckMhz * 1e6) / 8;
  return {
    sckMhz,
    sckKhz: sckMhz * 1000,
    bitTimeNs,
    maxBytesPerSec,
    steps: [
      `f_SCK = f_PCLK / ${prescaler} = ${sckMhz.toFixed(4)} MHz (${(sckMhz * 1000).toFixed(1)} kHz)`,
      `Chu kỳ 1 bit = ${bitTimeNs.toFixed(2)} ns · Băng thông lý thuyết tối đa ≈ ${(maxBytesPerSec / 1e6).toFixed(3)} MB/s`,
    ],
    assumption: 'Bỏ qua độ trễ CS, độ trễ xử lý DMA/ngắt và điện dung đường dây PCB.',
    reference: 'ST RM0008 / RM0090 — SPI Serial Peripheral Interface',
  };
}

/** 5. Register Bit Mask & Bitfield Calculator (32-bit MCU Registers) */
export function calcRegisterBits({ startBit = 0, width = 1, value = 1 }) {
  if (
    !Number.isInteger(startBit) ||
    startBit < 0 ||
    startBit > 31 ||
    !Number.isInteger(width) ||
    width < 1 ||
    startBit + width > 32 ||
    !Number.isInteger(value) ||
    value < 0
  ) {
    return {
      error: 'Vị trí bit ∈ [0..31], độ rộng ≥ 1 sao cho startBit + width ≤ 32, giá trị nguyên ≥ 0.',
    };
  }
  const maxFieldVal = width === 32 ? 0xffffffff : ((1 << width) - 1) >>> 0;
  const clamped = value & maxFieldVal;
  const mask = (maxFieldVal << startBit) >>> 0;
  const shifted = (clamped << startBit) >>> 0;
  const hex8 = (n) => `0x${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
  return {
    maskHex: hex8(mask),
    clearMaskHex: hex8(~mask >>> 0),
    shiftedHex: hex8(shifted),
    cSetExpr: `REG = (REG & ~${hex8(mask)}U) | (${clamped}U << ${startBit}U);`,
    overflowed: value > maxFieldVal,
  };
}

/** 6. ESP32 LEDC PWM Timing Calculator (Clock / Resolution Bits / Max Freq) */
export function calcEsp32Ledc({ clkMhz = 80, resolutionBits = 10, targetHz = 20000 }) {
  if (
    !Number.isFinite(clkMhz) ||
    clkMhz <= 0 ||
    !Number.isInteger(resolutionBits) ||
    resolutionBits < 1 ||
    resolutionBits > 20 ||
    !Number.isFinite(targetHz) ||
    targetHz <= 0
  ) {
    return {
      error: 'Xung nhịp APB (> 0 MHz), độ phân giải nguyên [1..20] bit và tần số mục tiêu > 0 Hz.',
    };
  }
  const fSrc = clkMhz * 1e6;
  const maxFreqHz = fSrc / Math.pow(2, resolutionBits);
  const maxBitsForTarget = Math.floor(Math.log2(fSrc / targetHz));
  const feasible = targetHz <= maxFreqHz;
  const warnings = feasible
    ? []
    : [
        `KHÔNG KHẢ THI: Với ${resolutionBits}-bit @ ${clkMhz} MHz, tần số tối đa chỉ đạt ${maxFreqHz.toFixed(1)} Hz (< ${targetHz} Hz). Hãy giảm độ phân giải xuống ≤ ${Math.max(1, maxBitsForTarget)} bit!`,
      ];
  return {
    maxFreqHz,
    maxBitsForTarget: Math.max(0, Math.min(20, maxBitsForTarget)),
    maxDuty: Math.pow(2, resolutionBits) - 1,
    feasible,
    warnings,
    steps: [
      `f_max(${resolutionBits}-bit) = ${clkMhz} MHz / 2^${resolutionBits} = ${maxFreqHz.toFixed(2)} Hz`,
      `Độ phân giải tối đa đạt được ở ${targetHz} Hz: ${Math.max(0, Math.min(20, maxBitsForTarget))} bit`,
      `Giá trị duty tối đa (2^${resolutionBits} - 1) = ${Math.pow(2, resolutionBits) - 1}`,
    ],
    assumption:
      'ESP32 LEDC dùng nguồn APB_CLK (80 MHz chuẩn); các dòng ESP32-C3/S3 có thể cấu hình XTAL_CLK 40 MHz.',
    reference: 'Espressif ESP-IDF LEDC Driver Technical Reference',
  };
}
