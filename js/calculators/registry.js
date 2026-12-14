// js/calculators/registry.js — Danh mục chuẩn hóa toàn bộ công cụ tính toán Cơ điện tử (Phase 3)

export const CALC_CATEGORIES = [
  { id: 'electronics', label: 'Điện tử', icon: '⚡' },
  { id: 'motion', label: 'Servo & Motion', icon: '⚙️' },
  { id: 'robotics', label: 'Robotics 2R/SCARA', icon: '🦾' },
  { id: 'plc', label: 'PLC & Modbus', icon: '🏭' },
  { id: 'motor', label: 'Motor & VFD', icon: '🔄' },
  { id: 'measurement', label: 'Đo lường & Thống kê', icon: '📊' },
  { id: 'cnc', label: 'CNC & Cơ khí', icon: '🛠' },
  { id: 'embedded', label: 'Nhúng STM32/ESP32', icon: '💻' },
];

export const CALCULATOR_CATALOG = [
  // 3.1 Electronics
  {
    id: 'elec-sp',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Điện trở Nối tiếp / Song song (N phần tử)',
    formula: 'R_s = ΣR_i ; 1/R_p = Σ(1/R_i)',
    tags: ['resistor', 'dien tro', 'noi tiep', 'song song'],
  },
  {
    id: 'elec-cap',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Tụ điện (Ghép, Năng lượng ½CV², Dung kháng Xc)',
    formula: 'E = ½CV² ; X_c = 1/(2πfC)',
    tags: ['capacitor', 'tu dien', 'xc', 'nang luong'],
  },
  {
    id: 'elec-rl',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Hằng số thời gian RL & Tần số cắt',
    formula: 'τ = L/R ; f_c = R/(2πL)',
    tags: ['rl', 'cuon cam', 'inductor', 'time constant'],
  },
  {
    id: 'elec-power',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Công suất điện DC / AC 1 pha / 3 pha',
    formula: 'P = √3·V·I·cosφ',
    tags: ['power', 'cong suat', 'ac', 'dc', '3 pha'],
  },
  {
    id: 'elec-runtime',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Thời gian chạy Pin (Battery Runtime & C-rate)',
    formula: 't = C·DoD·η / I_load',
    tags: ['pin', 'battery', 'runtime', 'lipo', '18650'],
  },
  {
    id: 'elec-adcdac',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Độ phân giải ADC / DAC & SQNR',
    formula: 'V_LSB = V_ref / (2^N - 1)',
    tags: ['adc', 'dac', 'lsb', 'resolution', 'stm32'],
  },
  {
    id: 'elec-freq',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Chuyển đổi Tần số ↔ Chu kỳ ↔ ω',
    formula: 'T = 1/f ; ω = 2πf',
    tags: ['frequency', 'tan so', 'chu ky', 'period'],
  },
  {
    id: 'elec-dcdc',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Nguồn xung Buck / Boost cơ bản (CCM)',
    formula: 'D_buck = V_out/(V_in·η)',
    tags: ['buck', 'boost', 'nguon xung', 'converter', 'inductor'],
  },
  {
    id: 'elec-xfmr',
    category: 'electronics',
    categoryLabel: 'Điện tử',
    name: 'Tỷ số Biến áp & Quy đổi trở kháng',
    formula: 'V1/V2 = N1/N2 = I2/I1',
    tags: ['transformer', 'bien ap', 'ratio'],
  },

  // 3.2 Servo & Motion Control
  {
    id: 'encoder-motion',
    category: 'motion',
    categoryLabel: 'Servo & Motion',
    name: 'Encoder PPR / CPR / Quadrature & Tần số xung',
    formula: 'CPR = PPR × M ; f = CPR·RPM/60',
    tags: ['encoder', 'ppr', 'cpr', 'quadrature'],
  },
  {
    id: 'servo-gear',
    category: 'motion',
    categoryLabel: 'Servo & Motion',
    name: 'Electronic Gear Ratio & Hộp số Servo',
    formula: 'P_cmd = P_enc·(M/N) ; T_out = T_in·i·η',
    tags: ['servo', 'electronic gear', 'gearbox', 'hop so', 'torque'],
  },
  {
    id: 'linear-drive',
    category: 'motion',
    categoryLabel: 'Servo & Motion',
    name: 'Ball Screw / Lead Screw / Belt Drive',
    formula: 'v = n·p/60 ; F = 2πTη/p',
    tags: ['ball screw', 'vitme', 'lead screw', 'belt', 'dai rang'],
  },
  {
    id: 'unit-dpos',
    category: 'motion',
    categoryLabel: 'Servo & Motion',
    name: 'UNIT & DPOS Calculator (ZMotion / Motion Controller)',
    formula: 'UNITS = P_out / U_rev ; DPOS = Home + dir·N/UNITS',
    tags: ['unit', 'dpos', 'zmotion', 'calibration', 'home offset'],
  },
  {
    id: 'motion-profile',
    category: 'motion',
    categoryLabel: 'Servo & Motion',
    name: 'Quỹ đạo hình thang (Trapezoidal Motion Profile)',
    formula: 't_acc = v_max/a ; s_acc = ½a·t²',
    tags: ['profile', 'quy dao', 'acceleration', 'gia toc'],
  },

  // 3.3 Robotics 2R & SCARA
  {
    id: 'scara-kinematics',
    category: 'robotics',
    categoryLabel: 'Robotics',
    name: 'Động học Robot 2R & SCARA (FK / IK / Jacobian / 2D SVG)',
    formula: 'x = L1·c1 + L2·c12 ; det(J) = L1·L2·sin(θ2)',
    tags: ['scara', '2r', 'robot', 'fk', 'ik', 'jacobian', 'singularity', 'workspace'],
  },

  // 3.4 PLC & Automation
  {
    id: 'plc-analog',
    category: 'plc',
    categoryLabel: 'PLC & Automation',
    name: 'PLC Analog Scaling (0–10V, 4–20mA, Custom Raw)',
    formula: 'Y = Y_min + (X-X_min)/(X_max-X_min)·(Y_max-Y_min)',
    tags: ['plc', 'analog', 'scaling', '4-20ma', '0-10v', 'siemens', '27648'],
  },
  {
    id: 'plc-timing',
    category: 'plc',
    categoryLabel: 'PLC & Automation',
    name: 'PLC Timer, Counter & Scan Cycle (HSC Check)',
    formula: 'f_max = 1 / (2·T_scan)',
    tags: ['plc', 'timer', 'counter', 'scan cycle', 'hsc'],
  },
  {
    id: 'plc-modbus-crc',
    category: 'plc',
    categoryLabel: 'PLC & Automation',
    name: 'Modbus Register & RTU CRC-16 Calculator',
    formula: 'Poly 0xA001, Init 0xFFFF (Lo-Hi)',
    tags: ['modbus', 'crc16', 'rtu', 'register', 'rs485'],
  },
  {
    id: 'plc-ieee754',
    category: 'plc',
    categoryLabel: 'PLC & Automation',
    name: 'IEEE-754 Float32, Base Bin/Dec/Hex & Endianness',
    formula: 'ABCD / CDAB / BADC / DCBA',
    tags: ['ieee754', 'float', 'endian', 'hex', 'binary', 'word', 'dword'],
  },

  // 3.5 Motor & VFD
  {
    id: 'motor-vfd',
    category: 'motor',
    categoryLabel: 'Motor & VFD',
    name: 'Động cơ cảm ứng & Biến tần VFD (Sync, Slip, Torque)',
    formula: 'n_s = 120f/P ; T = 9549.3·P_kW/n',
    tags: ['motor', 'vfd', 'bien tan', 'slip', 'dong bo', 'torque'],
  },

  // 3.6 Measurement & Research
  {
    id: 'meas-stats',
    category: 'measurement',
    categoryLabel: 'Đo lường & Thống kê',
    name: 'Phân tích Thực nghiệm: Mean, s/σ, MAE, RMSE, Hồi quy & R²',
    formula: 's = √(Σ(x-x̄)²/(n-1)) ; y = mx + b',
    tags: [
      'statistics',
      'thong ke',
      'rmse',
      'mae',
      'regression',
      'hoi quy',
      'r2',
      'csv',
      'excel',
      'repeatability',
    ],
  },

  // 3.7 CNC & Mechanical
  {
    id: 'cnc-speed',
    category: 'cnc',
    categoryLabel: 'CNC & Cơ khí',
    name: 'CNC Tốc độ cắt Vc, Spindle RPM, Feed Rate & G-code',
    formula: 'n = 1000·Vc/(πD) ; F = n·z·fz',
    tags: ['cnc', 'spindle', 'feed rate', 'chipload', 'gcode', 'gia cong'],
  },
  {
    id: 'mech-ratio',
    category: 'cnc',
    categoryLabel: 'CNC & Cơ khí',
    name: 'Tỷ số Bánh răng / Pulley & Chuyển đổi đơn vị Cơ khí',
    formula: 'i = Z2/Z1 ; mm↔in ; N↔kgf ; bar↔psi',
    tags: ['gear', 'pulley', 'banh rang', 'unit', 'don vi'],
  },

  // 3.8 Embedded Systems
  {
    id: 'stm32-timer',
    category: 'embedded',
    categoryLabel: 'Nhúng',
    name: 'STM32 Timer (APB ×2 Clock, PSC, ARR, CCR PWM)',
    formula: 'f = f_TIM / ((PSC+1)(ARR+1))',
    tags: ['stm32', 'timer', 'psc', 'arr', 'pwm', 'apb'],
  },
  {
    id: 'emb-comm',
    category: 'embedded',
    categoryLabel: 'Nhúng',
    name: 'UART Baud Rate, I2C 7↔8-bit, SPI Clock, Bitmask & ESP32 LEDC',
    formula: 'USARTDIV = f_CLK/(16·Baud) ; I2C_W = addr<<1',
    tags: ['uart', 'baud', 'i2c', 'spi', 'esp32', 'ledc', 'register', 'bit'],
  },
];
