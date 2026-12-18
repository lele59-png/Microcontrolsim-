import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Search,
  Sparkles,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import type { BoardDefinition } from '../types/models';

type PinFilterCategory = 'ALL' | 'ADC' | 'DAC' | 'PWM' | 'BUS' | 'POWER';

interface Esp32PinEntry {
  id: string;
  label: string;
  gpio: number | null;
  side: 'left' | 'right';
  slot: number;
  kind: 'power' | 'ground' | 'control' | 'gpio' | 'input_only' | 'flash';
  adcLabel?: string;
  dacLabel?: string;
  pwmCapable: boolean;
  busTags: string[];
  specialNoteMs?: string;
  specialNoteEn?: string;
}

interface Esp32VariantProfile {
  adcNoteMs: string;
  adcNoteEn: string;
  dacNoteMs: string;
  dacNoteEn: string;
  pwmNoteMs: string;
  pwmNoteEn: string;
  strappingNoteMs: string;
  strappingNoteEn: string;
  usbLabel: string;
  shieldLabel: string;
  leftPins: Omit<Esp32PinEntry, 'side' | 'slot'>[];
  rightPins: Omit<Esp32PinEntry, 'side' | 'slot'>[];
}

function buildClassicAdcMap(gpio: number): string | undefined {
  const map: Record<number, string> = {
    36: 'ADC1_CH0 (VP)',
    37: 'ADC1_CH1',
    38: 'ADC1_CH2',
    39: 'ADC1_CH3 (VN)',
    32: 'ADC1_CH4',
    33: 'ADC1_CH5',
    34: 'ADC1_CH6',
    35: 'ADC1_CH7',
    4: 'ADC2_CH0',
    0: 'ADC2_CH1',
    2: 'ADC2_CH2',
    15: 'ADC2_CH3',
    13: 'ADC2_CH4',
    12: 'ADC2_CH5',
    14: 'ADC2_CH6',
    27: 'ADC2_CH7',
    25: 'ADC2_CH8',
    26: 'ADC2_CH9',
  };
  return map[gpio];
}

function buildS2S3AdcMap(gpio: number): string | undefined {
  if (gpio >= 1 && gpio <= 10) return `ADC1_CH${gpio - 1}`;
  if (gpio >= 11 && gpio <= 20) return `ADC2_CH${gpio - 11}`;
  return undefined;
}

function buildC3AdcMap(gpio: number): string | undefined {
  if (gpio >= 0 && gpio <= 4) return `ADC1_CH${gpio}`;
  if (gpio === 5) return 'ADC2_CH0';
  return undefined;
}

function buildC6AdcMap(gpio: number): string | undefined {
  if (gpio >= 0 && gpio <= 6) return `ADC1_CH${gpio}`;
  return undefined;
}

function buildH2AdcMap(gpio: number): string | undefined {
  if (gpio >= 1 && gpio <= 5) return `ADC1_CH${gpio - 1}`;
  return undefined;
}

function makeGpioPin(
  board: BoardDefinition,
  gpio: number,
  options?: {
    label?: string;
    kind?: Esp32PinEntry['kind'];
    adcOverride?: string;
    dacOverride?: string;
    pwmOverride?: boolean;
    extraTags?: string[];
    noteMs?: string;
    noteEn?: string;
  }
): Omit<Esp32PinEntry, 'side' | 'slot'> {
  const gpioStr = String(gpio);
  const busTags: string[] = [...(options?.extraTags ?? [])];
  if (board.i2c.sda === gpioStr) busTags.push('I2C SDA');
  if (board.i2c.scl === gpioStr) busTags.push('I2C SCL');
  if (board.spi.mosi === gpioStr) busTags.push('SPI MOSI');
  if (board.spi.miso === gpioStr) busTags.push('SPI MISO');
  if (board.spi.sck === gpioStr) busTags.push('SPI SCK');
  if (board.spi.ss === gpioStr) busTags.push('SPI SS');
  board.uart.forEach((u, idx) => {
    if (u.tx === gpioStr) busTags.push(`UART${idx} TX`);
    if (u.rx === gpioStr) busTags.push(`UART${idx} RX`);
  });
  if (board.ledBuiltin === gpioStr) busTags.push('LED_BUILTIN');

  let adcLabel = options?.adcOverride;
  if (!adcLabel) {
    if (board.id === 'esp32_s2' || board.id === 'esp32_s3_devkit') {
      adcLabel = buildS2S3AdcMap(gpio);
    } else if (board.id === 'esp32_c3_supermini') {
      adcLabel = buildC3AdcMap(gpio);
    } else if (board.id === 'esp32_c6') {
      adcLabel = buildC6AdcMap(gpio);
    } else if (board.id === 'esp32_h2') {
      adcLabel = buildH2AdcMap(gpio);
    } else {
      adcLabel = buildClassicAdcMap(gpio);
    }
  }

  let dacLabel = options?.dacOverride;
  if (!dacLabel && board.dacPins.includes(gpioStr)) {
    if (gpio === 25 || gpio === 17) dacLabel = 'DAC1';
    else if (gpio === 26 || gpio === 18) dacLabel = 'DAC2';
    else dacLabel = 'DAC';
  }

  const isInputOnly = options?.kind === 'input_only';
  const isFlash = options?.kind === 'flash';
  const pwmCapable =
    options?.pwmOverride !== undefined
      ? options.pwmOverride
      : !isInputOnly && !isFlash && board.pwmPins.includes(gpioStr);

  return {
    id: `gpio_${gpio}_${options?.label ?? gpio}`,
    label: options?.label ?? `GPIO${gpio}`,
    gpio,
    kind: options?.kind ?? 'gpio',
    adcLabel,
    dacLabel,
    pwmCapable,
    busTags: Array.from(new Set(busTags)),
    specialNoteMs: options?.noteMs,
    specialNoteEn: options?.noteEn,
  };
}

function makePowerPin(
  label: string,
  kind: 'power' | 'ground' | 'control',
  noteMs: string,
  noteEn: string
): Omit<Esp32PinEntry, 'side' | 'slot'> {
  return {
    id: `pwr_${label}`,
    label,
    gpio: null,
    kind,
    pwmCapable: false,
    busTags: [kind === 'ground' ? '0V GND' : kind === 'power' ? 'POWER' : 'CTRL'],
    specialNoteMs: noteMs,
    specialNoteEn: noteEn,
  };
}

function getEsp32VariantProfile(board: BoardDefinition): Esp32VariantProfile {
  if (board.id === 'esp32_s2') {
    return {
      adcNoteMs: '13-bit SAR ADC (0–8191): ADC1 (GPIO1–10) selamat bersama Wi-Fi; ADC2 (GPIO11–20).',
      adcNoteEn: '13-bit SAR ADC (0–8191): ADC1 (GPIO1–10) safe with Wi-Fi; ADC2 (GPIO11–20).',
      dacNoteMs: '2 saluran DAC tulen 8-bit: GPIO17 (DAC1) & GPIO18 (DAC2).',
      dacNoteEn: '2 true 8-bit DAC channels: GPIO17 (DAC1) & GPIO18 (DAC2).',
      pwmNoteMs: 'LEDC PWM perkakasan 8 saluran pada kebanyakan GPIO output (GPIO1–GPIO21, GPIO33–42).',
      pwmNoteEn: '8-channel hardware LEDC PWM across output GPIOs (GPIO1–GPIO21, GPIO33–42).',
      strappingNoteMs: 'GPIO0 (BOOT), GPIO45/46 (strapping). GPIO19/20 adalah USB OTG D-/D+ asli.',
      strappingNoteEn: 'GPIO0 (BOOT), GPIO45/46 (strapping). GPIO19/20 are native USB OTG D-/D+.',
      usbLabel: 'USB-C / OTG',
      shieldLabel: 'ESP32-S2-WROOM',
      leftPins: [
        makePowerPin('3V3', 'power', 'Bekalan 3.3V terkawal.', 'Regulated 3.3V output.'),
        makePowerPin('EN', 'control', 'Reset cip aktif rendah (CHIP_PU).', 'Active-low chip enable / reset.'),
        makeGpioPin(board, 1),
        makeGpioPin(board, 2),
        makeGpioPin(board, 3),
        makeGpioPin(board, 4),
        makeGpioPin(board, 5),
        makeGpioPin(board, 6),
        makeGpioPin(board, 7),
        makeGpioPin(board, 8, { noteMs: 'Lalai I2C SDA.', noteEn: 'Default I2C SDA.' }),
        makeGpioPin(board, 9, { noteMs: 'Lalai I2C SCL.', noteEn: 'Default I2C SCL.' }),
        makeGpioPin(board, 10),
        makeGpioPin(board, 11),
        makeGpioPin(board, 12),
        makeGpioPin(board, 13),
        makeGpioPin(board, 14),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
      rightPins: [
        makePowerPin('5V', 'power', 'Input/output 5V USB.', '5V USB power rail.'),
        makeGpioPin(board, 0, {
          label: 'GPIO0 (BOOT)',
          noteMs: 'Butang BOOT muat turun firmware (strapping).',
          noteEn: 'Firmware download BOOT strapping pin.',
        }),
        makeGpioPin(board, 15, { noteMs: 'LED terbina Saola / ADC2_CH4.', noteEn: 'Onboard LED / ADC2_CH4.' }),
        makeGpioPin(board, 16),
        makeGpioPin(board, 17, { noteMs: 'DAC1 tulen 8-bit.', noteEn: 'True 8-bit DAC1 output.' }),
        makeGpioPin(board, 18, { noteMs: 'DAC2 tulen 8-bit / RGB LED.', noteEn: 'True 8-bit DAC2 / RGB LED.' }),
        makeGpioPin(board, 19, {
          pwmOverride: false,
          extraTags: ['USB D-'],
          noteMs: 'USB OTG D- (jangan guna jika USB serial aktif).',
          noteEn: 'Native USB OTG D- (avoid if USB CDC is active).',
        }),
        makeGpioPin(board, 20, {
          pwmOverride: false,
          extraTags: ['USB D+'],
          noteMs: 'USB OTG D+ (jangan guna jika USB serial aktif).',
          noteEn: 'Native USB OTG D+ (avoid if USB CDC is active).',
        }),
        makeGpioPin(board, 21),
        makeGpioPin(board, 33, { pwmOverride: true }),
        makeGpioPin(board, 34, { pwmOverride: true }),
        makeGpioPin(board, 35, { pwmOverride: true }),
        makeGpioPin(board, 36, { pwmOverride: true }),
        makeGpioPin(board, 37, { pwmOverride: true }),
        makeGpioPin(board, 43, { pwmOverride: true, noteMs: 'UART0 TXD0.', noteEn: 'UART0 TXD0.' }),
        makeGpioPin(board, 44, { pwmOverride: true, noteMs: 'UART0 RXD0.', noteEn: 'UART0 RXD0.' }),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
    };
  }

  if (board.id === 'esp32_s3_devkit') {
    return {
      adcNoteMs: '12-bit ADC (0–4095): ADC1 (GPIO1–10) serasi Wi-Fi; ADC2 (GPIO11–20) berkongsi radio Wi-Fi.',
      adcNoteEn: '12-bit ADC (0–4095): ADC1 (GPIO1–10) Wi-Fi safe; ADC2 (GPIO11–20) shared with Wi-Fi.',
      dacNoteMs: 'Tiada DAC perkakasan pada ESP32-S3 — guna PWM LEDC + penapis RC atau DAC I2C.',
      dacNoteEn: 'No hardware DAC on ESP32-S3 — use LEDC PWM + RC filter or external I2C DAC.',
      pwmNoteMs: 'LEDC PWM 8 saluran tersedia pada semua GPIO pengguna (GPIO1–21, 38–48).',
      pwmNoteEn: '8-channel hardware LEDC PWM available on user GPIOs (GPIO1–21, 38–48).',
      strappingNoteMs: 'GPIO0, 3, 45, 46 adalah pin strapping. GPIO19/20 = USB D-/D+; GPIO35–37 digunakan oleh Octal PSRAM (8MB).',
      strappingNoteEn: 'GPIO0, 3, 45, 46 are strapping pins. GPIO19/20 = native USB; GPIO35–37 reserved on Octal PSRAM.',
      usbLabel: 'Dual USB-C',
      shieldLabel: 'ESP32-S3-WROOM-1',
      leftPins: [
        makePowerPin('3V3', 'power', 'Bekalan 3.3V terkawal.', 'Regulated 3.3V supply.'),
        makePowerPin('RST', 'control', 'Reset cip EN/RST.', 'Chip reset (EN).'),
        makeGpioPin(board, 4),
        makeGpioPin(board, 5),
        makeGpioPin(board, 6),
        makeGpioPin(board, 7),
        makeGpioPin(board, 15),
        makeGpioPin(board, 16),
        makeGpioPin(board, 17),
        makeGpioPin(board, 18),
        makeGpioPin(board, 8, { noteMs: 'Lalai I2C SDA.', noteEn: 'Default I2C SDA.' }),
        makeGpioPin(board, 3, { noteMs: 'Pin strapping JTAG.', noteEn: 'JTAG strapping pin.' }),
        makeGpioPin(board, 46, { kind: 'input_only', noteMs: 'Strapping LOG_EN (elak tarik tinggi).', noteEn: 'Strapping LOG_EN.' }),
        makeGpioPin(board, 9, { noteMs: 'Lalai I2C SCL.', noteEn: 'Default I2C SCL.' }),
        makeGpioPin(board, 10),
        makeGpioPin(board, 11),
        makeGpioPin(board, 12),
        makeGpioPin(board, 13),
        makeGpioPin(board, 14),
        makePowerPin('5V', 'power', 'Bekalan kuasa 5V USB.', '5V USB power rail.'),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
      rightPins: [
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
        makeGpioPin(board, 43, { pwmOverride: true, noteMs: 'UART0 TX.', noteEn: 'UART0 TX.' }),
        makeGpioPin(board, 44, { pwmOverride: true, noteMs: 'UART0 RX.', noteEn: 'UART0 RX.' }),
        makeGpioPin(board, 1),
        makeGpioPin(board, 2),
        makeGpioPin(board, 42, { pwmOverride: true, extraTags: ['JTAG'] }),
        makeGpioPin(board, 41, { pwmOverride: true, extraTags: ['JTAG'] }),
        makeGpioPin(board, 40, { pwmOverride: true, extraTags: ['JTAG'] }),
        makeGpioPin(board, 39, { pwmOverride: true, extraTags: ['JTAG'] }),
        makeGpioPin(board, 38, { pwmOverride: true }),
        makeGpioPin(board, 37, { kind: 'flash', noteMs: 'Dikongsi dengan Octal PSRAM (elak).', noteEn: 'Shared with Octal PSRAM (avoid).' }),
        makeGpioPin(board, 36, { kind: 'flash', noteMs: 'Dikongsi dengan Octal PSRAM (elak).', noteEn: 'Shared with Octal PSRAM (avoid).' }),
        makeGpioPin(board, 35, { kind: 'flash', noteMs: 'Dikongsi dengan Octal PSRAM (elak).', noteEn: 'Shared with Octal PSRAM (avoid).' }),
        makeGpioPin(board, 0, { label: 'GPIO0 (BOOT)', pwmOverride: true, noteMs: 'Butang BOOT muat turun.', noteEn: 'Boot download strapping pin.' }),
        makeGpioPin(board, 45, { pwmOverride: true, noteMs: 'Strapping VSPI_VDD.', noteEn: 'Strapping VSPI_VDD.' }),
        makeGpioPin(board, 48, {
          pwmOverride: true,
          extraTags: ['RGB_BUILTIN'],
          noteMs: 'LED RGB WS2812 terbina (rgbLedWrite).',
          noteEn: 'Onboard WS2812 RGB LED (rgbLedWrite).',
        }),
        makeGpioPin(board, 47, { pwmOverride: true }),
        makeGpioPin(board, 21),
        makeGpioPin(board, 20, { pwmOverride: false, extraTags: ['USB D+'], noteMs: 'USB-JTAG/CDC D+.', noteEn: 'Native USB D+.' }),
        makeGpioPin(board, 19, { pwmOverride: false, extraTags: ['USB D-'], noteMs: 'USB-JTAG/CDC D-.', noteEn: 'Native USB D-.' }),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
    };
  }

  if (board.id === 'esp32_c3_supermini') {
    return {
      adcNoteMs: '12-bit ADC (0–4095): ADC1 (GPIO0–GPIO4 = A0–A4) stabil bersama Wi-Fi.',
      adcNoteEn: '12-bit ADC (0–4095): ADC1 (GPIO0–GPIO4 = A0–A4) safe alongside Wi-Fi.',
      dacNoteMs: 'Tiada DAC perkakasan pada ESP32-C3 — guna LEDC PWM.',
      dacNoteEn: 'No hardware DAC on ESP32-C3 — use hardware LEDC PWM.',
      pwmNoteMs: 'LEDC PWM 6 saluran tersedia pada semua GPIO 0–10, 20, 21.',
      pwmNoteEn: '6-channel hardware LEDC PWM available across GPIOs 0–10, 20, 21.',
      strappingNoteMs: 'GPIO2, GPIO8 (LED biru aktif-rendah), GPIO9 (BOOT) adalah pin strapping.',
      strappingNoteEn: 'GPIO2, GPIO8 (onboard LED active-low), GPIO9 (BOOT) are strapping pins.',
      usbLabel: 'USB-C',
      shieldLabel: 'ESP32-C3FH4',
      leftPins: [
        makeGpioPin(board, 5, { noteMs: 'ADC2_CH0 / SPI MISO.', noteEn: 'ADC2_CH0 / SPI MISO.' }),
        makeGpioPin(board, 6),
        makeGpioPin(board, 7),
        makeGpioPin(board, 8, { noteMs: 'LED_BUILTIN & I2C SDA (strapping).', noteEn: 'LED_BUILTIN & I2C SDA (strapping).' }),
        makeGpioPin(board, 9, { noteMs: 'Butang BOOT & I2C SCL (strapping).', noteEn: 'BOOT button & I2C SCL (strapping).' }),
        makeGpioPin(board, 10),
        makeGpioPin(board, 20, { noteMs: 'UART0 RX.', noteEn: 'UART0 RX.' }),
        makeGpioPin(board, 21, { noteMs: 'UART0 TX.', noteEn: 'UART0 TX.' }),
      ],
      rightPins: [
        makePowerPin('5V', 'power', 'Input/output kuasa USB 5V.', '5V USB VBUS rail.'),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
        makePowerPin('3V3', 'power', 'Keluaran LDO 3.3V.', '3.3V regulated output.'),
        makeGpioPin(board, 4, { noteMs: 'ADC1_CH4 / SPI SCK.', noteEn: 'ADC1_CH4 / SPI SCK.' }),
        makeGpioPin(board, 3, { noteMs: 'ADC1_CH3.', noteEn: 'ADC1_CH3.' }),
        makeGpioPin(board, 2, { noteMs: 'ADC1_CH2 (strapping).', noteEn: 'ADC1_CH2 (strapping).' }),
        makeGpioPin(board, 1, { noteMs: 'ADC1_CH1.', noteEn: 'ADC1_CH1.' }),
        makeGpioPin(board, 0, { noteMs: 'ADC1_CH0.', noteEn: 'ADC1_CH0.' }),
      ],
    };
  }

  if (board.id === 'esp32_c6') {
    return {
      adcNoteMs: '12-bit ADC (0–4095): ADC1 (GPIO0–GPIO6) selamat bersama Wi-Fi 6 & Zigbee/BLE.',
      adcNoteEn: '12-bit ADC (0–4095): ADC1 (GPIO0–GPIO6) safe alongside Wi-Fi 6 & Zigbee/BLE.',
      dacNoteMs: 'Tiada DAC perkakasan pada ESP32-C6 — guna LEDC PWM.',
      dacNoteEn: 'No hardware DAC on ESP32-C6 — use hardware LEDC PWM.',
      pwmNoteMs: 'LEDC PWM 6 saluran + MCPWM tersedia pada GPIO0–11, GPIO18–23.',
      pwmNoteEn: '6-channel LEDC PWM + MCPWM available across GPIO0–11, GPIO18–23.',
      strappingNoteMs: 'GPIO8 (RGB LED / strapping), GPIO9 (BOOT), GPIO15 (strapping). GPIO12/13 = USB D-/D+.',
      strappingNoteEn: 'GPIO8 (RGB LED / strapping), GPIO9 (BOOT), GPIO15 (strapping). GPIO12/13 = native USB.',
      usbLabel: 'Dual USB-C',
      shieldLabel: 'ESP32-C6-WROOM-1',
      leftPins: [
        makePowerPin('3V3', 'power', 'Bekalan 3.3V terkawal.', 'Regulated 3.3V rail.'),
        makePowerPin('RST', 'control', 'Reset cip EN.', 'Chip Reset (EN).'),
        makeGpioPin(board, 0),
        makeGpioPin(board, 1),
        makeGpioPin(board, 2),
        makeGpioPin(board, 3),
        makeGpioPin(board, 4),
        makeGpioPin(board, 5),
        makeGpioPin(board, 6, { noteMs: 'Lalai I2C SDA & ADC1_CH6.', noteEn: 'Default I2C SDA & ADC1_CH6.' }),
        makeGpioPin(board, 7, { noteMs: 'Lalai I2C SCL.', noteEn: 'Default I2C SCL.' }),
        makeGpioPin(board, 8, { extraTags: ['RGB_BUILTIN'], noteMs: 'LED RGB terbina / strapping.', noteEn: 'Onboard RGB LED / strapping.' }),
        makeGpioPin(board, 9, { noteMs: 'Butang BOOT (strapping).', noteEn: 'BOOT button strapping pin.' }),
        makePowerPin('5V', 'power', 'Bekalan USB 5V.', '5V USB rail.'),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
      rightPins: [
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
        makeGpioPin(board, 16, { pwmOverride: false, noteMs: 'UART0 TX.', noteEn: 'UART0 TX.' }),
        makeGpioPin(board, 17, { pwmOverride: false, noteMs: 'UART0 RX.', noteEn: 'UART0 RX.' }),
        makeGpioPin(board, 18),
        makeGpioPin(board, 19),
        makeGpioPin(board, 20),
        makeGpioPin(board, 21, { pwmOverride: true }),
        makeGpioPin(board, 22, { pwmOverride: true }),
        makeGpioPin(board, 23, { pwmOverride: true }),
        makeGpioPin(board, 15, { pwmOverride: true, noteMs: 'Strapping RF/JTAG.', noteEn: 'Strapping JTAG/RF.' }),
        makeGpioPin(board, 11),
        makeGpioPin(board, 10),
        makeGpioPin(board, 12, { pwmOverride: false, extraTags: ['USB D-'], noteMs: 'USB Serial/JTAG D-.', noteEn: 'USB Serial/JTAG D-.' }),
        makeGpioPin(board, 13, { pwmOverride: false, extraTags: ['USB D+'], noteMs: 'USB Serial/JTAG D+.', noteEn: 'USB Serial/JTAG D+.' }),
      ],
    };
  }

  if (board.id === 'esp32_h2') {
    return {
      adcNoteMs: '12-bit ADC (0–4095): ADC1 pada GPIO1–GPIO5 (A0–A4).',
      adcNoteEn: '12-bit ADC (0–4095): ADC1 on GPIO1–GPIO5 (A0–A4).',
      dacNoteMs: 'Tiada DAC perkakasan pada ESP32-H2 — guna LEDC PWM.',
      dacNoteEn: 'No hardware DAC on ESP32-H2 — use hardware LEDC PWM.',
      pwmNoteMs: 'LEDC PWM 6 saluran pada GPIO0–5, GPIO8–12.',
      pwmNoteEn: '6-channel LEDC PWM on GPIO0–5, GPIO8–12.',
      strappingNoteMs: 'ESP32-H2 menyokong BLE 5.0 & IEEE 802.15.4 (Zigbee/Thread) tanpa Wi-Fi. GPIO8 = RGB LED, GPIO9 = BOOT.',
      strappingNoteEn: 'ESP32-H2 features BLE 5.0 & Zigbee/Thread without Wi-Fi. GPIO8 = RGB LED, GPIO9 = BOOT.',
      usbLabel: 'Dual USB-C',
      shieldLabel: 'ESP32-H2-MINI-1',
      leftPins: [
        makePowerPin('3V3', 'power', 'Bekalan 3.3V terkawal.', 'Regulated 3.3V rail.'),
        makePowerPin('RST', 'control', 'Reset cip EN.', 'Chip Reset (EN).'),
        makeGpioPin(board, 0),
        makeGpioPin(board, 1),
        makeGpioPin(board, 2),
        makeGpioPin(board, 3),
        makeGpioPin(board, 4),
        makeGpioPin(board, 5),
        makeGpioPin(board, 8, { extraTags: ['RGB_BUILTIN'], noteMs: 'LED RGB terbina / strapping.', noteEn: 'Onboard RGB LED / strapping.' }),
        makeGpioPin(board, 9, { noteMs: 'Butang BOOT (strapping).', noteEn: 'BOOT button strapping pin.' }),
        makeGpioPin(board, 10),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
      rightPins: [
        makePowerPin('5V', 'power', 'Bekalan USB 5V.', '5V USB rail.'),
        makeGpioPin(board, 24, { noteMs: 'UART0 TX.', noteEn: 'UART0 TX.' }),
        makeGpioPin(board, 23, { noteMs: 'UART0 RX.', noteEn: 'UART0 RX.' }),
        makeGpioPin(board, 22, { noteMs: 'Lalai I2C SCL.', noteEn: 'Default I2C SCL.' }),
        makeGpioPin(board, 12, { noteMs: 'Lalai I2C SDA.', noteEn: 'Default I2C SDA.' }),
        makeGpioPin(board, 11),
        makeGpioPin(board, 13, { pwmOverride: true }),
        makeGpioPin(board, 14, { pwmOverride: true }),
        makeGpioPin(board, 25, { pwmOverride: true }),
        makeGpioPin(board, 26, { pwmOverride: false, extraTags: ['USB D-'], noteMs: 'USB Serial/JTAG D-.', noteEn: 'USB Serial/JTAG D-.' }),
        makeGpioPin(board, 27, { pwmOverride: false, extraTags: ['USB D+'], noteMs: 'USB Serial/JTAG D+.', noteEn: 'USB Serial/JTAG D+.' }),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
    };
  }

  if (board.id === 'esp32_cam') {
    return {
      adcNoteMs: '12-bit ADC (0–4095): GPIO32/33 tiada pada header; ADC2 pada GPIO0, 2, 4, 12–15 terganggu apabila Wi-Fi aktif.',
      adcNoteEn: '12-bit ADC (0–4095): Exposed ADC2 pins (GPIO0,2,4,12–15) conflict when Wi-Fi is active.',
      dacNoteMs: 'Tiada pin DAC bebas pada header ESP32-CAM (GPIO25/26 digunakan oleh kamera OV2640).',
      dacNoteEn: 'No free DAC pins on ESP32-CAM header (GPIO25/26 are wired to the OV2640 camera).',
      pwmNoteMs: 'LEDC PWM boleh digunakan pada GPIO2, 4, 12, 13, 14, 15 (elakkan konflik slot SD).',
      pwmNoteEn: 'LEDC PWM supported on GPIO2, 4, 12, 13, 14, 15 (watch MicroSD slot conflicts).',
      strappingNoteMs: 'Tarik GPIO0 ke GND untuk mod Flash. GPIO4 = LED Flash terang. GPIO2,4,12–15 dikongsi dengan MicroSD.',
      strappingNoteEn: 'Pull GPIO0 to GND to flash. GPIO4 = bright onboard Flash LED. GPIO2,4,12–15 shared with MicroSD.',
      usbLabel: 'No USB (FTDI)',
      shieldLabel: 'ESP32-S + OV2640',
      leftPins: [
        makePowerPin('5V', 'power', 'Input kuasa disyorkan (5V stabil).', 'Recommended 5V power input.'),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
        makeGpioPin(board, 12, { noteMs: 'SD DATA2 (elak tarik tinggi semasa boot).', noteEn: 'SD DATA2 (keep low during boot).' }),
        makeGpioPin(board, 13, { noteMs: 'SD DATA3 / SPI CS.', noteEn: 'SD DATA3 / SPI CS.' }),
        makeGpioPin(board, 15, { noteMs: 'SD CMD / SPI MOSI.', noteEn: 'SD CMD / SPI MOSI.' }),
        makeGpioPin(board, 14, { noteMs: 'SD CLK / SPI SCK.', noteEn: 'SD CLK / SPI SCK.' }),
        makeGpioPin(board, 2, { noteMs: 'SD DATA0 / LED kecil.', noteEn: 'SD DATA0 / onboard indicator.' }),
        makeGpioPin(board, 4, { noteMs: 'LED Flash terang (berkongsi SD DATA1).', noteEn: 'High-brightness Flash LED (shares SD DATA1).' }),
      ],
      rightPins: [
        makePowerPin('3V3', 'power', 'Bekalan 3.3V (arus tinggi tidak digalakkan).', '3.3V output/input rail.'),
        makeGpioPin(board, 16, { noteMs: 'UART2 RX (dikongsi dengan PSRAM CS pada sesetengah modul).', noteEn: 'UART2 RX (check PSRAM CS).' }),
        makeGpioPin(board, 0, { label: 'GPIO0 (FLASH)', noteMs: 'Sambung ke GND semasa muat naik firmware.', noteEn: 'Bridge to GND while flashing via FTDI.' }),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
        makePowerPin('VCC_OUT', 'power', 'Output bekalan 3.3V/5V (ikut jumper).', 'Selectable 3.3V/5V power output pin.'),
        makeGpioPin(board, 3, { label: 'U0R (GPIO3)', noteMs: 'UART0 RX untuk programmer FTDI.', noteEn: 'UART0 RX for FTDI programmer.' }),
        makeGpioPin(board, 1, { label: 'U0T (GPIO1)', noteMs: 'UART0 TX untuk programmer FTDI.', noteEn: 'UART0 TX for FTDI programmer.' }),
        makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
      ],
    };
  }

  // Classic ESP32: DevKit V1 (30-pin) vs WROOM-32 / WROVER (38-pin)
  const isModule38 = board.id === 'esp32_wroom_32' || board.id === 'esp32_wrover';
  const isWrover = board.id === 'esp32_wrover';

  const classicLeft: Omit<Esp32PinEntry, 'side' | 'slot'>[] = [
    makePowerPin('EN', 'control', 'Reset / Enable cip (tarik rendah untuk reset).', 'Chip Enable / Reset (active low).'),
    makeGpioPin(board, 36, { label: 'VP (GPIO36)', kind: 'input_only', noteMs: 'Input sahaja (tiada pull-up/pull-down dalaman).', noteEn: 'Input-only (no internal pull-up/down).' }),
    makeGpioPin(board, 39, { label: 'VN (GPIO39)', kind: 'input_only', noteMs: 'Input sahaja (tiada pull-up/pull-down dalaman).', noteEn: 'Input-only (no internal pull-up/down).' }),
    makeGpioPin(board, 34, { kind: 'input_only', noteMs: 'Input sahaja (tiada output atau pull-up dalaman).', noteEn: 'Input-only GPIO (no output driver/pull-up).' }),
    makeGpioPin(board, 35, { kind: 'input_only', noteMs: 'Input sahaja (tiada output atau pull-up dalaman).', noteEn: 'Input-only GPIO (no output driver/pull-up).' }),
    makeGpioPin(board, 32, { pwmOverride: true, extraTags: ['TOUCH9'] }),
    makeGpioPin(board, 33, { pwmOverride: true, extraTags: ['TOUCH8'] }),
    makeGpioPin(board, 25, { noteMs: 'Saluran DAC1 tulen 8-bit.', noteEn: 'True 8-bit DAC1 output.' }),
    makeGpioPin(board, 26, { noteMs: 'Saluran DAC2 tulen 8-bit.', noteEn: 'True 8-bit DAC2 output.' }),
    makeGpioPin(board, 27, { extraTags: ['TOUCH7'] }),
    makeGpioPin(board, 14, { extraTags: ['HSPI CLK', 'TOUCH6'] }),
    makeGpioPin(board, 12, { extraTags: ['HSPI MISO', 'TOUCH5'], noteMs: 'Strapping MTDI (jangan tarik tinggi semasa boot).', noteEn: 'Strapping MTDI (keep low at boot).' }),
    makeGpioPin(board, 13, { extraTags: ['HSPI MOSI', 'TOUCH4'] }),
    ...(isModule38
      ? [
          makeGpioPin(board, 9, { kind: 'flash', noteMs: 'Flash SPI D2 (jangan guna).', noteEn: 'Internal SPI Flash D2 (do not use).' }),
          makeGpioPin(board, 10, { kind: 'flash', noteMs: 'Flash SPI D3 (jangan guna).', noteEn: 'Internal SPI Flash D3 (do not use).' }),
          makeGpioPin(board, 11, { kind: 'flash', noteMs: 'Flash SPI CMD (jangan guna).', noteEn: 'Internal SPI Flash CMD (do not use).' }),
        ]
      : []),
    makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
    makePowerPin('VIN', 'power', 'Input kuasa 5V–9V ke pengatur voltan.', '5V–9V power input to onboard 3.3V LDO.'),
  ];

  const classicRight: Omit<Esp32PinEntry, 'side' | 'slot'>[] = [
    makePowerPin('3V3', 'power', 'Keluaran kuasa 3.3V terkawal.', 'Regulated 3.3V power rail.'),
    makePowerPin('GND', 'ground', 'Rujukan 0V Ground.', '0V Ground reference.'),
    makeGpioPin(board, 23, { noteMs: 'VSPI MOSI lalai.', noteEn: 'Default VSPI MOSI.' }),
    makeGpioPin(board, 22, { noteMs: 'I2C SCL lalai.', noteEn: 'Default I2C SCL.' }),
    makeGpioPin(board, 1, { label: 'TX0 (GPIO1)', pwmOverride: false, noteMs: 'UART0 TX (Monitor Bersiri).', noteEn: 'UART0 TX (Serial Monitor).' }),
    makeGpioPin(board, 3, { label: 'RX0 (GPIO3)', pwmOverride: false, noteMs: 'UART0 RX (Monitor Bersiri).', noteEn: 'UART0 RX (Serial Monitor).' }),
    makeGpioPin(board, 21, { noteMs: 'I2C SDA lalai.', noteEn: 'Default I2C SDA.' }),
    makeGpioPin(board, 19, { noteMs: 'VSPI MISO lalai.', noteEn: 'Default VSPI MISO.' }),
    makeGpioPin(board, 18, { noteMs: 'VSPI SCK lalai.', noteEn: 'Default VSPI SCK.' }),
    makeGpioPin(board, 5, { noteMs: 'VSPI SS / Strapping (keluar PWM semasa boot).', noteEn: 'VSPI SS / Boot strapping pin.' }),
    ...(isWrover
      ? [
          makeGpioPin(board, 17, { kind: 'flash', noteMs: 'Digunakan oleh PSRAM 8MB pada WROVER.', noteEn: 'Reserved for 8MB PSRAM on WROVER.' }),
          makeGpioPin(board, 16, { kind: 'flash', noteMs: 'Digunakan oleh PSRAM 8MB pada WROVER.', noteEn: 'Reserved for 8MB PSRAM on WROVER.' }),
        ]
      : [
          makeGpioPin(board, 17, { pwmOverride: true, noteMs: 'UART2 TX.', noteEn: 'UART2 TX.' }),
          makeGpioPin(board, 16, { pwmOverride: true, noteMs: 'UART2 RX.', noteEn: 'UART2 RX.' }),
        ]),
    makeGpioPin(board, 4, { extraTags: ['TOUCH0'] }),
    makeGpioPin(board, 2, { noteMs: 'LED terbina + strapping BOOT.', noteEn: 'Onboard LED + boot strapping.' }),
    makeGpioPin(board, 15, { extraTags: ['HSPI SS', 'TOUCH3'], noteMs: 'Strapping (kawal log boot).', noteEn: 'Boot log strapping pin.' }),
    ...(isModule38
      ? [
          makeGpioPin(board, 0, { label: 'GPIO0 (BOOT)', noteMs: 'Butang BOOT muat turun.', noteEn: 'Download BOOT strapping pin.' }),
          makeGpioPin(board, 8, { kind: 'flash', noteMs: 'Flash SPI D1 (jangan guna).', noteEn: 'Internal SPI Flash D1 (do not use).' }),
          makeGpioPin(board, 7, { kind: 'flash', noteMs: 'Flash SPI D0 (jangan guna).', noteEn: 'Internal SPI Flash D0 (do not use).' }),
          makeGpioPin(board, 6, { kind: 'flash', noteMs: 'Flash SPI CLK (jangan guna).', noteEn: 'Internal SPI Flash CLK (do not use).' }),
        ]
      : []),
  ];

  return {
    adcNoteMs: '12-bit ADC (0–4095): ADC1 (GPIO32–39) selamat ketika Wi-Fi aktif. ADC2 (GPIO0,2,4,12–15,25–27) tidak boleh dibaca semasa Wi-Fi aktif.',
    adcNoteEn: '12-bit ADC (0–4095): ADC1 (GPIO32–39) works with Wi-Fi active. ADC2 (GPIO0,2,4,12–15,25–27) conflicts with active Wi-Fi.',
    dacNoteMs: '2 saluran DAC tulen 8-bit: GPIO25 (DAC1) & GPIO26 (DAC2) melalui dacWrite().',
    dacNoteEn: '2 true 8-bit DAC channels: GPIO25 (DAC1) & GPIO26 (DAC2) via dacWrite().',
    pwmNoteMs: '16 saluran PWM LEDC perkakasan pada semua pin output (kecuali GPIO34/35/36/39 input-sahaja).',
    pwmNoteEn: '16 hardware LEDC PWM channels on all output GPIOs (except input-only GPIO34/35/36/39).',
    strappingNoteMs: isWrover
      ? 'GPIO34–39 input sahaja. GPIO6–11 = Flash SPI & GPIO16–17 = PSRAM 8MB (elakkan).'
      : 'GPIO34–39 input sahaja. GPIO6–11 digunakan Flash SPI dalaman. Strapping: GPIO0, 2, 5, 12, 15.',
    strappingNoteEn: isWrover
      ? 'GPIO34–39 are input-only. GPIO6–11 = SPI Flash & GPIO16–17 = 8MB PSRAM (reserved).'
      : 'GPIO34–39 are input-only. GPIO6–11 wired to internal SPI Flash. Strapping: GPIO0, 2, 5, 12, 15.',
    usbLabel: isModule38 ? 'SMD Module' : 'Micro-USB',
    shieldLabel: isWrover ? 'ESP32-WROVER-E' : 'ESP-WROOM-32',
    leftPins: classicLeft,
    rightPins: classicRight,
  };
}

interface Esp32PinoutModalProps {
  open: boolean;
  onClose: () => void;
  initialBoardId?: string;
}

export const Esp32PinoutModal: React.FC<Esp32PinoutModalProps> = ({
  open,
  onClose,
  initialBoardId,
}) => {
  const { state, selectedBoard, selectBoard, t } = useIde();
  const isMs = state.lang === 'ms';

  const esp32Boards = useMemo(
    () => state.boards.filter((b) => b.family === 'esp32'),
    [state.boards]
  );

  const [variantId, setVariantId] = useState<string>(() => {
    if (initialBoardId && esp32Boards.some((b) => b.id === initialBoardId)) return initialBoardId;
    if (selectedBoard.family === 'esp32') return selectedBoard.id;
    return esp32Boards[0]?.id ?? 'esp32';
  });
  const [filterCat, setFilterCat] = useState<PinFilterCategory>('ALL');
  const [pinSearch, setPinSearch] = useState('');
  const [activePinId, setActivePinId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialBoardId && esp32Boards.some((b) => b.id === initialBoardId)) {
      setVariantId(initialBoardId);
    } else if (selectedBoard.family === 'esp32') {
      setVariantId(selectedBoard.id);
    }
    setActivePinId(null);
  }, [open, initialBoardId, selectedBoard.id, selectedBoard.family, esp32Boards]);

  const activeBoard = useMemo(
    () => esp32Boards.find((b) => b.id === variantId) ?? esp32Boards[0] ?? selectedBoard,
    [esp32Boards, variantId, selectedBoard]
  );

  const profile = useMemo(() => getEsp32VariantProfile(activeBoard), [activeBoard]);

  const allPins = useMemo<Esp32PinEntry[]>(() => {
    const left = profile.leftPins.map((p, idx) => ({
      ...p,
      id: `${p.id}_L${idx}`,
      side: 'left' as const,
      slot: idx,
    }));
    const right = profile.rightPins.map((p, idx) => ({
      ...p,
      id: `${p.id}_R${idx}`,
      side: 'right' as const,
      slot: idx,
    }));
    return [...left, ...right];
  }, [profile]);

  const matchesPinFilter = (pin: Esp32PinEntry): boolean => {
    if (filterCat === 'ADC' && !pin.adcLabel) return false;
    if (filterCat === 'DAC' && !pin.dacLabel) return false;
    if (filterCat === 'PWM' && !pin.pwmCapable) return false;
    if (
      filterCat === 'BUS' &&
      !pin.busTags.some((tag) => /I2C|SPI|UART|USB/i.test(tag))
    ) {
      return false;
    }
    if (
      filterCat === 'POWER' &&
      pin.kind !== 'power' &&
      pin.kind !== 'ground' &&
      pin.kind !== 'control'
    ) {
      return false;
    }

    const q = pinSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      pin.label.toLowerCase().includes(q) ||
      (pin.gpio !== null && (`gpio${pin.gpio}`.includes(q) || String(pin.gpio) === q)) ||
      (pin.adcLabel?.toLowerCase().includes(q) ?? false) ||
      (pin.dacLabel?.toLowerCase().includes(q) ?? false) ||
      (pin.pwmCapable && 'pwm'.includes(q)) ||
      pin.busTags.some((tag) => tag.toLowerCase().includes(q)) ||
      (pin.specialNoteMs?.toLowerCase().includes(q) ?? false) ||
      (pin.specialNoteEn?.toLowerCase().includes(q) ?? false)
    );
  };

  const filteredPins = allPins.filter(matchesPinFilter);
  const selectedPin = allPins.find((p) => p.id === activePinId) ?? filteredPins[0] ?? null;

  if (!open) return null;

  const leftPins = allPins.filter((p) => p.side === 'left');
  const rightPins = allPins.filter((p) => p.side === 'right');
  const maxRows = Math.max(leftPins.length, rightPins.length);
  const rowStep = 24;
  const svgHeight = Math.max(360, 138 + maxRows * rowStep);
  const svgWidth = 560;

  const pinBadgeColor = (pin: Esp32PinEntry): string => {
    if (pin.kind === 'power') return '#ef4444';
    if (pin.kind === 'ground') return '#64748b';
    if (pin.kind === 'control') return '#a855f7';
    if (pin.kind === 'flash') return '#f43f5e';
    if (pin.dacLabel) return '#f59e0b';
    if (pin.kind === 'input_only') return '#ec4899';
    if (filterCat === 'ADC' && pin.adcLabel) return '#0ea5e9';
    if (filterCat === 'PWM' && pin.pwmCapable) return '#10b981';
    if (pin.adcLabel && pin.pwmCapable) return '#14b8a6';
    if (pin.adcLabel) return '#0ea5e9';
    if (pin.pwmCapable) return '#10b981';
    return '#94a3b8';
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cpu className="w-5 h-5 text-teal-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base truncate">
                {isMs
                  ? 'Rajah Pinout Pantas ESP32 (ADC · DAC · PWM · Bas)'
                  : 'ESP32 Quick-Reference Pinout Diagram (ADC · DAC · PWM · Buses)'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {activeBoard.name} · {activeBoard.mcu} · {activeBoard.fqbn} · 3.3V Logic
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedBoard.id !== activeBoard.id && (
              <button
                type="button"
                onClick={() => selectBoard(activeBoard.id)}
                className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
              >
                {isMs ? 'Guna Board Ini' : 'Use This Board'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Variant Switcher + Filter Bar */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {esp32Boards.map((b) => {
              const active = b.id === activeBoard.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setVariantId(b.id);
                    setActivePinId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-code cursor-pointer border transition-colors ${
                    active
                      ? 'bg-teal-600 border-teal-500 text-white font-semibold'
                      : 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] hover:border-teal-500/60'
                  }`}
                >
                  {b.name.replace(' (AI-Thinker)', '').replace(' Saola / DevKit', '')}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['ALL', isMs ? 'Semua Pin' : 'All Pins'],
                  ['ADC', 'ADC (Analog In)'],
                  ['DAC', 'DAC (Analog Out)'],
                  ['PWM', 'PWM (LEDC)'],
                  ['BUS', 'I2C / SPI / UART'],
                  ['POWER', isMs ? 'Kuasa / GND' : 'Power / GND'],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCat(cat)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer border ${
                    filterCat === cat
                      ? 'bg-sky-600 border-sky-500 text-white'
                      : 'bg-[var(--ide-header-surface)] border-[var(--ide-border-subtle)] hover:border-sky-500/50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={pinSearch}
                onChange={(e) => setPinSearch(e.target.value)}
                placeholder={isMs ? 'Cari GPIO, ADC1, DAC1, SDA, PWM...' : 'Search GPIO, ADC1, DAC1, SDA, PWM...'}
                className="w-full h-7.5 pl-8 pr-7 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-xs font-mono-code focus:outline-none focus:border-teal-500"
              />
              {pinSearch && (
                <button
                  type="button"
                  onClick={() => setPinSearch('')}
                  aria-label={isMs ? 'Kosongkan carian' : 'Clear search'}
                  className="absolute right-1.5 top-1.5 p-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-auto p-4 space-y-3.5 text-xs">
          {/* ADC / DAC / PWM / Warnings Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded-xl border border-sky-500/35 bg-sky-500/8 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-sky-600 dark:text-sky-300">
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>ADC ({activeBoard.adcBits}-bit)</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {isMs ? profile.adcNoteMs : profile.adcNoteEn}
              </p>
            </div>

            <div className="p-2.5 rounded-xl border border-amber-500/35 bg-amber-500/8 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-300">
                <Waves className="w-3.5 h-3.5 shrink-0" />
                <span>DAC (True Analog)</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {isMs ? profile.dacNoteMs : profile.dacNoteEn}
              </p>
            </div>

            <div className="p-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/8 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-300">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>PWM (LEDC)</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {isMs ? profile.pwmNoteMs : profile.pwmNoteEn}
              </p>
            </div>

            <div className="p-2.5 rounded-xl border border-rose-500/35 bg-rose-500/8 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{isMs ? 'Strapping & Amaran' : 'Strapping & Notes'}</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {isMs ? profile.strappingNoteMs : profile.strappingNoteEn}
              </p>
            </div>
          </div>

          {/* Diagram + Pin Details + Pin Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* Interactive SVG Board Pinout */}
            <div className="lg:col-span-6 rounded-xl border border-[var(--ide-border-subtle)] bg-slate-950 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-code text-slate-300">
                <span className="font-bold text-teal-400">
                  {isMs ? 'Klik mana-mana pin pada rajah:' : 'Click any pin on the diagram:'}
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-sky-500" /> ADC
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500" /> DAC
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> PWM
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-pink-500" /> IN-ONLY
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> PWR/FLASH
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="w-full h-auto min-w-[420px] select-none"
                >
                  {/* Board PCB Body */}
                  <rect
                    x={178}
                    y={24}
                    width={204}
                    height={svgHeight - 44}
                    rx={14}
                    fill={activeBoard.pcbColor || '#171c22'}
                    stroke="#334155"
                    strokeWidth={2}
                  />

                  {/* Antenna Meander Area */}
                  <rect
                    x={216}
                    y={30}
                    width={128}
                    height={26}
                    rx={4}
                    fill="#0f172a"
                    stroke="#475569"
                    strokeDasharray="3 2"
                  />
                  <path
                    d="M232 48 V36 H244 V48 H256 V36 H268 V48 H280 V36 H292 V48 H304 V36 H316 V48 H328"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth={2}
                  />

                  {/* RF Metal Shield */}
                  <rect
                    x={208}
                    y={60}
                    width={144}
                    height={94}
                    rx={6}
                    fill="#cbd5e1"
                    stroke="#64748b"
                    strokeWidth={1.5}
                  />
                  <text
                    x={280}
                    y={104}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontSize={11}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {profile.shieldLabel}
                  </text>
                  <text
                    x={280}
                    y={122}
                    textAnchor="middle"
                    fill="#334155"
                    fontSize={9}
                    fontFamily="monospace"
                  >
                    {activeBoard.mcu}
                  </text>

                  {/* Board Quick Bus Callout on PCB */}
                  <rect
                    x={204}
                    y={170}
                    width={152}
                    height={92}
                    rx={6}
                    fill="#0f172a"
                    stroke="#1e293b"
                  />
                  <text x={280} y={188} textAnchor="middle" fill="#2dd4bf" fontSize={9.5} fontWeight="bold" fontFamily="monospace">
                    DEFAULT BUS PINS
                  </text>
                  <text x={280} y={204} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontFamily="monospace">
                    I2C: SDA {activeBoard.i2c.sda} / SCL {activeBoard.i2c.scl}
                  </text>
                  <text x={280} y={219} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontFamily="monospace">
                    SPI: MOSI {activeBoard.spi.mosi} MISO {activeBoard.spi.miso}
                  </text>
                  <text x={280} y={233} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontFamily="monospace">
                    SCK {activeBoard.spi.sck} · SS {activeBoard.spi.ss}
                  </text>
                  <text x={280} y={248} textAnchor="middle" fill="#38bdf8" fontSize={8.5} fontFamily="monospace">
                    LED_BUILTIN: GPIO{activeBoard.ledBuiltin}
                  </text>

                  {/* USB Port at Bottom */}
                  <rect
                    x={244}
                    y={svgHeight - 36}
                    width={72}
                    height={24}
                    rx={4}
                    fill="#94a3b8"
                    stroke="#475569"
                  />
                  <text
                    x={280}
                    y={svgHeight - 21}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontSize={8.5}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {profile.usbLabel}
                  </text>

                  {/* Left Header Pins */}
                  {leftPins.map((pin, idx) => {
                    const cy = 86 + idx * rowStep;
                    const matched = matchesPinFilter(pin);
                    const isSelected = selectedPin?.id === pin.id;
                    const color = pinBadgeColor(pin);
                    const caps = [
                      pin.dacLabel ? pin.dacLabel : null,
                      pin.adcLabel ? pin.adcLabel.split(' ')[0] : null,
                      pin.pwmCapable ? 'PWM' : null,
                    ]
                      .filter(Boolean)
                      .slice(0, 2)
                      .join(' · ');

                    return (
                      <g
                        key={pin.id}
                        onClick={() => setActivePinId(pin.id)}
                        style={{ cursor: 'pointer', opacity: matched ? 1 : 0.24 }}
                      >
                        <line x1={164} y1={cy} x2={186} y2={cy} stroke={color} strokeWidth={2} />
                        <circle
                          cx={190}
                          cy={cy}
                          r={isSelected ? 5.5 : 4.2}
                          fill={isSelected ? '#ffffff' : color}
                          stroke={isSelected ? '#2dd4bf' : '#0f172a'}
                          strokeWidth={1.5}
                        />
                        <rect
                          x={8}
                          y={cy - 9}
                          width={154}
                          height={18}
                          rx={4}
                          fill={isSelected ? '#134e4a' : '#0f172a'}
                          stroke={isSelected ? '#2dd4bf' : color}
                          strokeWidth={isSelected ? 1.6 : 0.8}
                        />
                        <text
                          x={156}
                          y={cy + 3.5}
                          textAnchor="end"
                          fill="#f8fafc"
                          fontSize={9.5}
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {pin.label}
                        </text>
                        {caps && (
                          <text
                            x={14}
                            y={cy + 3.2}
                            textAnchor="start"
                            fill={color}
                            fontSize={8}
                            fontFamily="monospace"
                          >
                            {caps}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Right Header Pins */}
                  {rightPins.map((pin, idx) => {
                    const cy = 86 + idx * rowStep;
                    const matched = matchesPinFilter(pin);
                    const isSelected = selectedPin?.id === pin.id;
                    const color = pinBadgeColor(pin);
                    const caps = [
                      pin.dacLabel ? pin.dacLabel : null,
                      pin.adcLabel ? pin.adcLabel.split(' ')[0] : null,
                      pin.pwmCapable ? 'PWM' : null,
                    ]
                      .filter(Boolean)
                      .slice(0, 2)
                      .join(' · ');

                    return (
                      <g
                        key={pin.id}
                        onClick={() => setActivePinId(pin.id)}
                        style={{ cursor: 'pointer', opacity: matched ? 1 : 0.24 }}
                      >
                        <line x1={374} y1={cy} x2={396} y2={cy} stroke={color} strokeWidth={2} />
                        <circle
                          cx={370}
                          cy={cy}
                          r={isSelected ? 5.5 : 4.2}
                          fill={isSelected ? '#ffffff' : color}
                          stroke={isSelected ? '#2dd4bf' : '#0f172a'}
                          strokeWidth={1.5}
                        />
                        <rect
                          x={398}
                          y={cy - 9}
                          width={154}
                          height={18}
                          rx={4}
                          fill={isSelected ? '#134e4a' : '#0f172a'}
                          stroke={isSelected ? '#2dd4bf' : color}
                          strokeWidth={isSelected ? 1.6 : 0.8}
                        />
                        <text
                          x={404}
                          y={cy + 3.5}
                          textAnchor="start"
                          fill="#f8fafc"
                          fontSize={9.5}
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {pin.label}
                        </text>
                        {caps && (
                          <text
                            x={546}
                            y={cy + 3.2}
                            textAnchor="end"
                            fill={color}
                            fontSize={8}
                            fontFamily="monospace"
                          >
                            {caps}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Selected Pin Inspector + Full Lookup Table */}
            <div className="lg:col-span-6 space-y-3">
              {selectedPin && (
                <div className="p-3 rounded-xl border border-teal-500/40 bg-teal-500/8 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-teal-500 shrink-0" />
                      <span className="font-bold text-sm font-mono-code">{selectedPin.label}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-teal-300 font-mono-code text-[10.5px]">
                      {selectedPin.side === 'left'
                        ? isMs
                          ? 'Baris Kiri'
                          : 'Left Header'
                        : isMs
                        ? 'Baris Kanan'
                        : 'Right Header'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 font-mono-code text-[10.5px]">
                    {selectedPin.adcLabel && (
                      <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-600 dark:text-sky-300 font-semibold">
                        ADC: {selectedPin.adcLabel}
                      </span>
                    )}
                    {selectedPin.dacLabel && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 font-semibold">
                        DAC: {selectedPin.dacLabel}
                      </span>
                    )}
                    {selectedPin.pwmCapable && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-semibold">
                        PWM (LEDC / analogWrite)
                      </span>
                    )}
                    {selectedPin.kind === 'input_only' && (
                      <span className="px-2 py-0.5 rounded bg-pink-500/20 text-pink-600 dark:text-pink-300 font-semibold">
                        INPUT ONLY
                      </span>
                    )}
                    {selectedPin.kind === 'flash' && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 font-semibold">
                        RESERVED FLASH / PSRAM
                      </span>
                    )}
                    {selectedPin.busTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {(selectedPin.specialNoteMs || selectedPin.specialNoteEn) && (
                    <p className="text-[11.5px] text-slate-600 dark:text-slate-300">
                      {isMs ? selectedPin.specialNoteMs : selectedPin.specialNoteEn}
                    </p>
                  )}
                </div>
              )}

              {/* Searchable Pin Table */}
              <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
                <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between text-[11px] font-bold">
                  <span>
                    {isMs
                      ? `Jadual Pin (${filteredPins.length}/${allPins.length} dipapar)`
                      : `Pin Lookup Table (${filteredPins.length}/${allPins.length} shown)`}
                  </span>
                  <span className="font-mono-code text-[10px] text-slate-500">
                    ADC {activeBoard.adcBits}-bit · DAC {activeBoard.dacPins.length}ch · PWM {activeBoard.pwmPins.length}
                  </span>
                </div>
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="sticky top-0 bg-[var(--ide-panel-surface)] border-b border-[var(--ide-border-subtle)] font-mono-code text-[10px] text-slate-500">
                      <tr>
                        <th className="py-1.5 px-2.5">Pin</th>
                        <th className="py-1.5 px-2">ADC</th>
                        <th className="py-1.5 px-2">DAC</th>
                        <th className="py-1.5 px-2">PWM</th>
                        <th className="py-1.5 px-2.5">{isMs ? 'Fungsi / Nota' : 'Functions / Notes'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ide-border-subtle)]">
                      {filteredPins.map((pin) => {
                        const isSel = selectedPin?.id === pin.id;
                        return (
                          <tr
                            key={pin.id}
                            onClick={() => setActivePinId(pin.id)}
                            className={`cursor-pointer transition-colors ${
                              isSel
                                ? 'bg-teal-500/15'
                                : 'hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-1.5 px-2.5 font-mono-code font-bold whitespace-nowrap">
                              {pin.label}
                            </td>
                            <td className="py-1.5 px-2 font-mono-code text-sky-600 dark:text-sky-300 whitespace-nowrap">
                              {pin.adcLabel ?? '—'}
                            </td>
                            <td className="py-1.5 px-2 font-mono-code text-amber-600 dark:text-amber-300 whitespace-nowrap">
                              {pin.dacLabel ?? '—'}
                            </td>
                            <td className="py-1.5 px-2 font-mono-code whitespace-nowrap">
                              {pin.pwmCapable ? (
                                <span className="text-emerald-600 dark:text-emerald-300 font-semibold">
                                  LEDC ✓
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-[10.5px] text-slate-500 dark:text-slate-300">
                              <span className="font-mono-code text-slate-700 dark:text-slate-200">
                                {pin.busTags.join(', ')}
                              </span>
                              {(pin.specialNoteMs || pin.specialNoteEn) && (
                                <span>
                                  {pin.busTags.length > 0 ? ' — ' : ''}
                                  {isMs ? pin.specialNoteMs : pin.specialNoteEn}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredPins.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500 space-y-2">
                            <div>
                              {isMs ? 'Tiada pin sepadan dengan penapis.' : 'No pins match your filter.'}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setFilterCat('ALL');
                                setPinSearch('');
                              }}
                              className="px-2.5 py-1 rounded-md border border-[var(--ide-border-subtle)] hover:border-teal-500 text-[11px] font-semibold text-teal-600 dark:text-teal-300 cursor-pointer"
                            >
                              {isMs ? 'Set Semula Penapis' : 'Reset Filters'}
                            </button>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
