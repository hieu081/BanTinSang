# Technical References & Engineering Standards — MechaHub v2.0.0

Tài liệu tập hợp các nguồn tham chiếu kỹ thuật chính thức, quy ước tọa độ, giả thiết áp dụng và giới hạn vật lý cho toàn bộ bộ công cụ tính toán trong **MechaHub – Personal Engineering Workspace v2.0.0**.

> **Cảnh báo an toàn kỹ thuật:** Các công cụ tính toán trong MechaHub hỗ trợ phân tích nhanh và học tập/thiết kế sơ bộ. Đối với hệ thống điện áp cao (> 60V DC / điện lưới AC), hệ thống pin công suất lớn, máy CNC, robot công nghiệp và mạch an toàn (safety-critical), kỹ sư bắt buộc phải kiểm tra lại bằng datasheet chính thức, tiêu chuẩn IEC/ISO/UL liên quan và quy trình thử nghiệm thực tế.

---

## 1. Electronics (3.1)

| Công cụ | Công thức chuẩn | Giả thiết & Giới hạn | Nguồn tham chiếu |
|---|---|---|---|
| Định luật Ohm & Công suất | $V = I R$, $P = V I = I^2 R = V^2 / R$ | Tải thuần trở DC hoặc RMS AC ($\cos\varphi = 1$) | IEC 60050; Sedra & Smith, *Microelectronic Circuits* |
| Cầu phân áp (Voltage Divider) | $V_{out} = V_{in} \frac{R_2}{R_1 + R_2}$ | Không tải ($R_{load} \gg R_2$); tổng trở quá cao gây sai số ADC | Horowitz & Hill, *The Art of Electronics*, 3rd Ed. |
| Điện trở giới hạn LED | $R = \frac{V_s - V_f}{I_f}$, chọn chuẩn E24 gần nhất $\ge R$ | Nguồn DC ổn áp; bỏ qua biến thiên $V_f(T)$ | IEC 60063 (dãy E12/E24/E96) |
| Điện trở ghép Nối tiếp / Song song | $R_s = \sum R_i$, $R_p = (\sum 1/R_i)^{-1}$ | Các điện trở tuyến tính, cùng nhiệt độ | IEC 60050 |
| Tụ điện (Nối tiếp / Song song / Năng lượng / Dung kháng) | $C_p = \sum C_i$, $C_s = (\sum 1/C_i)^{-1}$, $E = \frac{1}{2}CV^2$, $X_C = \frac{1}{2\pi f C}$ | Tụ lý tưởng (bỏ qua ESR, ESL) | Horowitz & Hill, Ch. 1 |
| Hằng số thời gian RC & RL | $\tau_{RC} = R C$, $f_c = \frac{1}{2\pi R C}$; $\tau_{RL} = L/R$, $f_c = \frac{R}{2\pi L}$ | Mạch bậc 1 tuyến tính; đạt 63.2% sau $1\tau$, 99.3% sau $5\tau$ | Nilsson & Riedel, *Electric Circuits* |
| Độ rộng mạch đồng PCB | $A = \left(\frac{I}{k \cdot \Delta T^{0.44}}\right)^{1/0.725}$ (mil²), $w = A / t$ | Lớp ngoài $k=0.048$, lớp trong $k=0.024$; 1 oz ≈ 1.378 mil; ngoại suy khi $I > 35A$ | **IPC-2221A** (Generic Standard on Printed Board Design, Sec. 6.2) |
| Sụt áp dây đồng 2 chiều | $R = \frac{2 \rho(T) L}{A}$, $\Delta V = I R$, $\rho(T) = 0.01724[1 + 0.00393(T - 20)]$ | Dây đồng ủ tiêu chuẩn (100% IACS), dòng DC; cảnh báo phi thực tế khi $\Delta V \ge V_{src}$ và quá nhiệt khi $J > 6\text{–}10\text{ A/mm}^2$ | **IEC 60228** (Conductors of insulated cables) |
| Pin LiPo / Battery Pack (nS mP) | $V_{nom} = S \cdot V_{cell}$, $C_{pack} = P \cdot C_{cell}$, $E = V_{nom} C_{pack}$ | Số cell $S, P \in \mathbb{Z}^+$; bắt buộc BMS cân bằng; cảnh báo an toàn DC > 60V và > 100 Wh | IEC 62133; Datasheet cell 18650 (Samsung/LG/Sony) |
| Độ phân giải ADC / DAC | $V_{LSB} = \frac{V_{ref}}{2^N - 1}$ (endpoint) hoặc $\frac{V_{ref}}{2^N}$ (ideal quantization) | Sai số lượng tử hóa lý tưởng $\pm 0.5\text{ LSB}$; chưa tính INL/DNL/nhiễu | Analog Devices MT-001; TI SLAU508 |
| Mạch nguồn xung cơ bản (Buck / Boost) | Buck: $D = \frac{V_{out}}{V_{in}\eta}$, $\Delta I_L = \frac{(V_{in}-V_{out})D}{f_{sw} L}$; Boost: $D = 1 - \frac{V_{in}\eta}{V_{out}}$ | Chế độ dẫn liên tục (CCM), thiết kế sơ bộ — phải kiểm tra bão hòa cuộn cảm & vòng hồi tiếp | TI SLVA477B (*Basic Calculation of a Buck Converter's Power Stage*); Erickson & Maksimović |
| Biến áp lý tưởng | $\frac{V_1}{V_2} = \frac{N_1}{N_2} = \frac{I_2}{I_1}$, $Z_1 = (N_1/N_2)^2 Z_2$ | Bỏ qua tổn hao lõi, từ thông tản và điện trở cuộn dây | Chapman, *Electric Machinery Fundamentals* |

---

## 2. Servo & Motion Control (3.2)

| Công cụ | Công thức chuẩn | Quy ước & Ghi chú quan trọng | Nguồn tham chiếu |
|---|---|---|---|
| Quadrature Encoder | $\text{CPR} = \text{PPR} \times M$ ($M \in \{1, 2, 4\}$), $f = \frac{\text{CPR} \cdot n}{60}$ | $4\times$ đếm cả cạnh lên và xuống của kênh A và B | Omron E6B2 Technical Guide; US Digital Encoder Basics |
| Electronic Gear Ratio | $N_{cmd} \cdot \frac{N_{num}}{N_{den}} = P_{enc}$ | Thay đổi độ phân giải xung lệnh servo trên 1 vòng trục motor | Panasonic MINAS A6 / Mitsubishi MR-J4 / Delta ASDA-B2 Manuals |
| Hộp số (Gearbox) | $n_{out} = \frac{n_{in}}{i}$, $T_{out} = T_{in} \cdot i \cdot \eta$ | $\eta$: hiệu suất cơ khí (hộp số hành tinh 1 cấp ~90–96%, trục vít bánh vít ~50–75%) | Shigley's *Mechanical Engineering Design* |
| Vitme bi (Ball Screw) | $v = \frac{n \cdot p}{60}$ (mm/s), $F = \frac{2\pi T \eta}{p}$ ($p$ tính theo m) | Hiệu suất vitme bi $\eta \approx 0.85\text{–}0.95$; vitme thường (lead screw) kiểm tra tự hãm $\tan\lambda < \mu$ | THK / HIWIN Ballscrew Technical Catalog |
| Truyền động Đai răng | $L_{rev} = Z \cdot p_{belt}$ (mm/vòng) | Ví dụ GT2 ($p=2\text{ mm}$), pulley 20 răng → 40 mm/vòng | Gates PowerGrip GT2 Catalog |
| **UNIT & DPOS (ZMotion / Motion Controller)** | $\text{Pulses/Rev}_{out} = P_{cmd} \cdot i_{gear}$, $\text{UNITS} = \frac{\text{Pulses/Rev}_{out}}{U_{rev}}$, $\text{DPOS} = \text{HomeOffset} + \text{dir} \cdot \frac{N_{pulse}}{\text{UNITS}}$ | **Phân biệt rõ:** (1) Xung encoder phản hồi, (2) Xung lệnh vào servo driver sau electronic gear $P_{cmd}$, (3) Tỷ số truyền cơ khí $i_{gear}$, (4) Hệ số `UNITS` (xung trên 1 đơn vị người dùng: mm hoặc độ), (5) Chiều quay (`+1`/`-1`) và `HomeOffset`. Không áp dụng một công thức chung cho mọi hãng PLC/Motion Controller. | **ZMotion ZBasic Programming Manual** (`UNITS`, `DPOS`, `MPOS` specification) |
| Quỹ đạo hình thang (Trapezoidal Profile) | $t_a = v_{max}/a$, $s_a = \frac{1}{2}a t_a^2$; nếu $2s_a > S$ chuyển sang quỹ đạo tam giác $v_{peak} = \sqrt{a S}$ | Gia tốc đối xứng ($a_{acc} = a_{dec}$), bỏ qua jerk (khác S-curve) | Lynch & Park, *Modern Robotics*, Ch. 9 |

---

## 3. Robotics — 2R Planar & 4-DOF SCARA (3.3)

- **Quy ước hình học:** Khớp 1 tại gốc $(0,0)$ với chiều dài thanh $L_1$, khớp 2 gắn thanh $L_2$. Góc thực tế trong hệ tọa độ chuẩn: $\theta_1 = d_1 (J_1 + O_1)$, $\theta_2 = d_2 (J_2 + O_2)$ với $d_k \in \{+1\text{ (CCW)}, -1\text{ (CW)}\}$ và offset home $O_k$.
- **Forward Kinematics (FK):**
  $$x = L_1 \cos\theta_1 + L_2 \cos(\theta_1 + \theta_2), \quad y = L_1 \sin\theta_1 + L_2 \sin(\theta_1 + \theta_2), \quad z = z_0 + d_3 J_3$$
- **Inverse Kinematics (IK):**
  $$\cos\theta_2 = \frac{x^2 + y^2 - L_1^2 - L_2^2}{2 L_1 L_2}$$
  - Điều kiện tới được (Reachability): $|L_1 - L_2| \le \sqrt{x^2 + y^2} \le L_1 + L_2$.
  - Hai nhánh nghiệm: **Elbow-Down** ($\theta_2 = +\arccos(\cos\theta_2)$) và **Elbow-Up** ($\theta_2 = -\arccos(\cos\theta_2)$), với $\theta_1 = \operatorname{atan2}(y, x) - \operatorname{atan2}(L_2 \sin\theta_2, L_1 + L_2 \cos\theta_2)$.
- **Jacobian 2×2 & Phát hiện kỳ dị (Singularity):**
  $$J(\theta_1, \theta_2) = \begin{bmatrix} -L_1 s_1 - L_2 s_{12} & -L_2 s_{12} \\ L_1 c_1 + L_2 c_{12} & L_2 c_{12} \end{bmatrix}, \quad \det(J) = L_1 L_2 \sin\theta_2$$
  Kỳ dị xảy ra khi $|\sin\theta_2| \to 0$ ($\theta_2 \approx 0^\circ$ duỗi thẳng biên ngoài hoặc $\theta_2 \approx \pm 180^\circ$ gập sát biên trong).
- **Nguồn tham chiếu:** John J. Craig, *Introduction to Robotics: Mechanics and Control* (4th Ed.); Mark W. Spong et al., *Robot Modeling and Control*.

---

## 4. PLC & Automation (3.4)

- **Analog Scaling tổng quát:**
  $$Y = Y_{min} + \frac{X - X_{min}}{X_{max} - X_{min}}(Y_{max} - Y_{min})$$
  Cho phép chọn cấu hình dải raw theo từng hãng PLC: Siemens S7 (`0..27648` / `-27648..27648`), Mitsubishi/Omron (`0..4000`), 12-bit (`0..4095`), 16-bit (`0..65535`), hoặc tùy chỉnh. Với **4–20mA**, phát hiện lỗi đứt dây (under-range $< 3.6\text{ mA}$) và quá ngưỡng ($> 20.5\text{ mA}$) theo chuẩn NAMUR NE 43.
- **Modbus RTU CRC-16:** Đa thức đảo `0xA001`, giá trị khởi tạo `0xFFFF`, truyền byte thấp (Lo) trước, byte cao (Hi) sau. Nguồn: *Modbus over Serial Line Specification and Implementation Guide V1.02* (Modbus Organization).
- **IEEE-754 Single Precision (32-bit Float):** 1 bit dấu, 8 bit mũ (bias 127), 23 bit phần định trị; hỗ trợ kiểm tra Endianness (`ABCD`, `CDAB`, `BADC`, `DCBA`). Nguồn: **IEEE Std 754-2019**.

---

## 5. Motor & VFD (3.5)

- Tốc độ đồng bộ: $n_s = \frac{120 f}{P}$ (vòng/phút), độ trượt $s = \frac{n_s - n}{n_s} \times 100\%$.
- Mô-men định mức: $T = \frac{9550 \cdot P_{kW}}{n}$ (N·m) (từ $P = T \omega = T \cdot 2\pi n / 60$, $60000 / 2\pi \approx 9549.297$).
- Công suất điện 3 pha: $P_{3\phi} = \sqrt{3} V_L I_L \cos\varphi$; Hiệu suất $\eta = P_{mech} / P_{elec}$.
- **Lưu ý vận hành VFD:** Khi giảm tần số thấp ($< 15\text{–}20\text{ Hz}$), quạt làm mát gắn trục động cơ quay chậm làm giảm khả năng tản nhiệt; trên tần số định mức (vùng suy giảm từ thông / field weakening), công suất giữ không đổi và mô-men cực đại giảm tỷ lệ nghịch với tốc độ.
- **Nguồn tham chiếu:** IEC 60034-1; Stephen J. Chapman, *Electric Machinery Fundamentals*.

---

## 6. Measurement & Research Statistics (3.6)

- **Phân biệt bắt buộc:**
  - Độ lệch chuẩn **mẫu** (Sample StdDev, hiệu chỉnh Bessel): $s = \sqrt{\frac{1}{n-1}\sum (x_i - \bar{x})^2}$ (dùng khi ước lượng từ tập mẫu thực nghiệm).
  - Độ lệch chuẩn **tổng thể** (Population StdDev): $\sigma = \sqrt{\frac{1}{n}\sum (x_i - \mu)^2}$.
  - Không đánh đồng **Accuracy** (độ đúng so với chuẩn), **Precision** (độ chụm), **Repeatability** (độ lặp lại cùng điều kiện) và **Resolution** (độ phân giải nhỏ nhất đọc được) — theo **JCGM 200:2012 (VIM)** và **ISO 5725**.
- **Chỉ số sai số:** $\text{MAE} = \frac{1}{n}\sum |y_i - \hat{y}_i|$, $\text{RMSE} = \sqrt{\frac{1}{n}\sum (y_i - \hat{y}_i)^2}$.
- **Hồi quy tuyến tính OLS:** $m = \frac{\sum (x_i - \bar{x})(y_i - \bar{y})}{\sum (x_i - \bar{x})^2}$, $b = \bar{y} - m\bar{x}$, $R^2 = 1 - \frac{SS_{res}}{SS_{tot}}$.

---

## 7. CNC & Mechanical (3.7)

- Tốc độ cắt & trục chính: $V_c = \frac{\pi D n}{1000}$ (m/min) $\Leftrightarrow n = \frac{1000 V_c}{\pi D}$ (RPM).
- Lượng chạy dao: $F = n \cdot z \cdot f_z$ (mm/min), trong đó $z$ là số me cắt, $f_z$ là chipload (mm/răng).
- **Cảnh báo an toàn:** Không tự động sinh hoặc chạy G-code trực tiếp trên máy CNC khi chưa khai báo WCS (`G54`), chiều cao an toàn, tốc độ trục chính tối đa, chiều quay dao và kiểm tra va chạm trên bộ mô phỏng.
- **Nguồn tham chiếu:** *Machinery's Handbook* (31st Ed.); Sandvik Coromant Machining Formulas; ISO 6983 (G-code).

---

## 8. Embedded Systems (3.8)

- **STM32 Timer:** $f_{PWM} = \frac{f_{TIM\_CLK}}{(\text{PSC} + 1)(\text{ARR} + 1)}$, độ phân giải $\log_2(\text{ARR} + 1)$ bit. **Lưu ý quan trọng:** trên họ STM32F1/F4/H7, nếu bộ chia APB prescaler khác 1, xung nhịp cấp cho Timer thường được nhân đôi ($f_{TIM\_CLK} = 2 \times f_{PCLK}$); luôn kiểm tra Clock Tree trong STM32CubeMX / Reference Manual (ví dụ **ST RM0008** cho STM32F103, **RM0090** cho STM32F4).
- **UART Baud Rate:** $\text{USARTDIV} = \frac{f_{CLK}}{16 \cdot \text{Baud}}$ (oversampling 16×); sai số baud tổng nên giữ $< 2\%$ để tránh lỗi khung truyền.
- **I2C 7-bit ↔ 8-bit:** `WriteAddr = (addr7 << 1) | 0`, `ReadAddr = (addr7 << 1) | 1` (NXP UM10204 I2C-bus Specification).
- **ESP32 LEDC PWM:** $f_{max} = \frac{f_{src}}{2^{\text{bits}}}$ (Espressif ESP-IDF LEDC Technical Reference).
