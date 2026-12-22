import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Bluetooth,
  Bot,
  Check,
  Code2,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  Home,
  Lightbulb,
  Pencil,
  Play,
  Plus,
  Power,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sliders,
  Square,
  Thermometer,
  Trash2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import type { BtRemoteTelemetrySnapshot } from '../types/models';

type BotPageTab = 'CHAT' | 'COMMANDS' | 'ARDUINO_CODE';
type BotRunMode = 'SIMULATOR' | 'LIVE_API';

interface TelegramInlineBtn {
  label: string;
  command: string;
}

interface TelegramMessage {
  id: string;
  sender: 'USER' | 'BOT' | 'ALERT';
  text: string;
  ts: number;
  buttons?: TelegramInlineBtn[][];
}

interface CustomBotCommand {
  id: string;
  command: string; // e.g. /led_on
  descriptionMs: string;
  descriptionEn: string;
  gpio: number;
  action: 'HIGH' | 'LOW' | 'TOGGLE' | 'STATUS' | 'SENSOR' | 'ALL_ON' | 'ALL_OFF';
  replyMs: string;
  replyEn: string;
  builtin?: boolean;
  showInMenu?: boolean;
}

const CUSTOM_CMDS_STORAGE_KEY = 'microcontrolsim_tg_custom_cmds_v1';

const COMMAND_PRESETS: Array<{
  command: string;
  gpio: number;
  action: CustomBotCommand['action'];
  replyMs: string;
  replyEn: string;
}> = [
  {
    command: '/led_on',
    gpio: 23,
    action: 'HIGH',
    replyMs: 'LED utama (GPIO 23) telah DIHIDUPKAN.',
    replyEn: 'Main LED (GPIO 23) turned ON.',
  },
  {
    command: '/led_off',
    gpio: 23,
    action: 'LOW',
    replyMs: 'LED utama (GPIO 23) telah DIPADAMKAN.',
    replyEn: 'Main LED (GPIO 23) turned OFF.',
  },
  {
    command: '/sensor_read',
    gpio: 0,
    action: 'SENSOR',
    replyMs: 'Membaca data sensor ESP32...',
    replyEn: 'Reading ESP32 sensor telemetry...',
  },
  {
    command: '/kipas_on',
    gpio: 19,
    action: 'HIGH',
    replyMs: 'Kipas (Relay 1 / GPIO 19) telah DIHIDUPKAN.',
    replyEn: 'Fan (Relay 1 / GPIO 19) turned ON.',
  },
  {
    command: '/kipas_off',
    gpio: 19,
    action: 'LOW',
    replyMs: 'Kipas (Relay 1 / GPIO 19) telah DIPADAMKAN.',
    replyEn: 'Fan (Relay 1 / GPIO 19) turned OFF.',
  },
  {
    command: '/status',
    gpio: 0,
    action: 'STATUS',
    replyMs: 'Menunjukkan status semasa GPIO ESP32.',
    replyEn: 'Showing current ESP32 GPIO status.',
  },
];

interface EspBotOutputs {
  led1: boolean; // GPIO 23
  led2: boolean; // GPIO 22
  led3: boolean; // GPIO 21
  relay1: boolean; // GPIO 19
  relay2: boolean; // GPIO 18
  buzzer: boolean; // GPIO 25
  pwmDuty: number;
  tempC: number;
  humidityPct: number;
  distanceCm: number;
  pirMotion: boolean;
}

const DEFAULT_OUTPUTS: EspBotOutputs = {
  led1: false,
  led2: false,
  led3: false,
  relay1: false,
  relay2: false,
  buzzer: false,
  pwmDuty: 140,
  tempC: 27.4,
  humidityPct: 62,
  distanceCm: 48,
  pirMotion: false,
};

const DEFAULT_CUSTOM_COMMANDS: CustomBotCommand[] = [
  {
    id: 'cmd_led_on',
    command: '/led_on',
    descriptionMs: 'Hidupkan LED Utama (GPIO 23)',
    descriptionEn: 'Turn ON Main LED (GPIO 23)',
    gpio: 23,
    action: 'HIGH',
    replyMs: 'LED utama (GPIO 23) telah DIHIDUPKAN.',
    replyEn: 'Main LED (GPIO 23) turned ON.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_led_off',
    command: '/led_off',
    descriptionMs: 'Padamkan LED Utama (GPIO 23)',
    descriptionEn: 'Turn OFF Main LED (GPIO 23)',
    gpio: 23,
    action: 'LOW',
    replyMs: 'LED utama (GPIO 23) telah DIPADAMKAN.',
    replyEn: 'Main LED (GPIO 23) turned OFF.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_sensor_read',
    command: '/sensor_read',
    descriptionMs: 'Baca semua data sensor ESP32 (DHT22, SR04, PIR)',
    descriptionEn: 'Read all ESP32 sensor values (DHT22, SR04, PIR)',
    gpio: 0,
    action: 'SENSOR',
    replyMs: 'Bacaan sensor ESP32 terkini dihantar.',
    replyEn: 'Latest ESP32 sensor readings sent.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_led1_on',
    command: '/led1_on',
    descriptionMs: 'Hidupkan LED 1 (GPIO 23)',
    descriptionEn: 'Turn ON LED 1 (GPIO 23)',
    gpio: 23,
    action: 'HIGH',
    replyMs: 'LED 1 (GPIO 23) telah DIHIDUPKAN.',
    replyEn: 'LED 1 (GPIO 23) turned ON.',
    builtin: true,
  },
  {
    id: 'cmd_led1_off',
    command: '/led1_off',
    descriptionMs: 'Padamkan LED 1 (GPIO 23)',
    descriptionEn: 'Turn OFF LED 1 (GPIO 23)',
    gpio: 23,
    action: 'LOW',
    replyMs: 'LED 1 (GPIO 23) telah DIPADAMKAN.',
    replyEn: 'LED 1 (GPIO 23) turned OFF.',
    builtin: true,
  },
  {
    id: 'cmd_led2_on',
    command: '/led2_on',
    descriptionMs: 'Hidupkan LED 2 (GPIO 22)',
    descriptionEn: 'Turn ON LED 2 (GPIO 22)',
    gpio: 22,
    action: 'HIGH',
    replyMs: 'LED 2 (GPIO 22) telah DIHIDUPKAN.',
    replyEn: 'LED 2 (GPIO 22) turned ON.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_led2_off',
    command: '/led2_off',
    descriptionMs: 'Padamkan LED 2 (GPIO 22)',
    descriptionEn: 'Turn OFF LED 2 (GPIO 22)',
    gpio: 22,
    action: 'LOW',
    replyMs: 'LED 2 (GPIO 22) telah DIPADAMKAN.',
    replyEn: 'LED 2 (GPIO 22) turned OFF.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_led3_on',
    command: '/led3_on',
    descriptionMs: 'Hidupkan LED 3 (GPIO 21)',
    descriptionEn: 'Turn ON LED 3 (GPIO 21)',
    gpio: 21,
    action: 'HIGH',
    replyMs: 'LED 3 (GPIO 21) telah DIHIDUPKAN.',
    replyEn: 'LED 3 (GPIO 21) turned ON.',
    builtin: true,
  },
  {
    id: 'cmd_led3_off',
    command: '/led3_off',
    descriptionMs: 'Padamkan LED 3 (GPIO 21)',
    descriptionEn: 'Turn OFF LED 3 (GPIO 21)',
    gpio: 21,
    action: 'LOW',
    replyMs: 'LED 3 (GPIO 21) telah DIPADAMKAN.',
    replyEn: 'LED 3 (GPIO 21) turned OFF.',
    builtin: true,
  },
  {
    id: 'cmd_r1_on',
    command: '/relay1_on',
    descriptionMs: 'Aktifkan Relay 1 (GPIO 19)',
    descriptionEn: 'Enable Relay 1 (GPIO 19)',
    gpio: 19,
    action: 'HIGH',
    replyMs: 'RELAY 1 (GPIO 19) = ON.',
    replyEn: 'RELAY 1 (GPIO 19) = ON.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_r1_off',
    command: '/relay1_off',
    descriptionMs: 'Nyahaktifkan Relay 1 (GPIO 19)',
    descriptionEn: 'Disable Relay 1 (GPIO 19)',
    gpio: 19,
    action: 'LOW',
    replyMs: 'RELAY 1 (GPIO 19) = OFF.',
    replyEn: 'RELAY 1 (GPIO 19) = OFF.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_r2_on',
    command: '/relay2_on',
    descriptionMs: 'Aktifkan Relay 2 (GPIO 18)',
    descriptionEn: 'Enable Relay 2 (GPIO 18)',
    gpio: 18,
    action: 'HIGH',
    replyMs: 'RELAY 2 (GPIO 18) = ON.',
    replyEn: 'RELAY 2 (GPIO 18) = ON.',
    builtin: true,
  },
  {
    id: 'cmd_r2_off',
    command: '/relay2_off',
    descriptionMs: 'Nyahaktifkan Relay 2 (GPIO 18)',
    descriptionEn: 'Disable Relay 2 (GPIO 18)',
    gpio: 18,
    action: 'LOW',
    replyMs: 'RELAY 2 (GPIO 18) = OFF.',
    replyEn: 'RELAY 2 (GPIO 18) = OFF.',
    builtin: true,
  },
  {
    id: 'cmd_bz_on',
    command: '/buzzer_on',
    descriptionMs: 'Hidupkan Buzzer (GPIO 25)',
    descriptionEn: 'Turn ON Buzzer (GPIO 25)',
    gpio: 25,
    action: 'HIGH',
    replyMs: 'BUZZER (GPIO 25) sedang berbunyi.',
    replyEn: 'BUZZER (GPIO 25) is ON.',
    builtin: true,
    showInMenu: true,
  },
  {
    id: 'cmd_bz_off',
    command: '/buzzer_off',
    descriptionMs: 'Senyapkan Buzzer (GPIO 25)',
    descriptionEn: 'Mute Buzzer (GPIO 25)',
    gpio: 25,
    action: 'LOW',
    replyMs: 'BUZZER (GPIO 25) telah disenyapkan.',
    replyEn: 'BUZZER (GPIO 25) is OFF.',
    builtin: true,
    showInMenu: true,
  },
];

function isPinAction(action: CustomBotCommand['action']): boolean {
  return action === 'HIGH' || action === 'LOW' || action === 'TOGGLE';
}

function loadSavedCommands(): CustomBotCommand[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_CMDS_STORAGE_KEY);
    if (!raw) return DEFAULT_CUSTOM_COMMANDS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_CUSTOM_COMMANDS;
    const valid = parsed.filter(
      (item): item is CustomBotCommand =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as CustomBotCommand).command === 'string' &&
        typeof (item as CustomBotCommand).action === 'string'
    );
    if (valid.length === 0) return DEFAULT_CUSTOM_COMMANDS;
    // Ensure essential defaults (/led_on, /led_off, /sensor_read) exist if upgrading
    const existing = new Set(valid.map((c) => c.command.toLowerCase()));
    const required = DEFAULT_CUSTOM_COMMANDS.filter(
      (d) =>
        (d.command === '/led_on' || d.command === '/led_off' || d.command === '/sensor_read') &&
        !existing.has(d.command)
    );
    return [...required, ...valid];
  } catch {
    return DEFAULT_CUSTOM_COMMANDS;
  }
}

function buildQuickMenuButtons(cmds: CustomBotCommand[]): TelegramInlineBtn[][] {
  const menuItems: TelegramInlineBtn[] = cmds
    .filter((c) => c.showInMenu)
    .map((c) => ({
      label: c.command.replace(/^\//, '').toUpperCase().replace(/_/g, ' '),
      command: c.command,
    }));

  const existingCmds = new Set(cmds.filter((c) => c.showInMenu).map((c) => c.command.toLowerCase()));
  if (!existingCmds.has('/status')) {
    menuItems.push({ label: 'STATUS GPIO', command: '/status' });
  }
  if (!existingCmds.has('/sensor_read') && !existingCmds.has('/sensor')) {
    menuItems.push({ label: 'SENSOR READ', command: '/sensor_read' });
  }
  menuItems.push({ label: 'ALL ON', command: '/all_on' });
  menuItems.push({ label: 'ALL OFF', command: '/all_off' });

  const rows: TelegramInlineBtn[][] = [];
  for (let i = 0; i < menuItems.length; i += 4) {
    rows.push(menuItems.slice(i, i + 4));
  }
  return rows;
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const Esp32TelegramBotPage: React.FC = () => {
  const {
    state,
    selectedBoard,
    setActiveScreen,
    applyBtRemoteInput,
    getBtRemoteTelemetrySnapshot,
    updateFileCode,
  } = useIde();

  const isMs = state.lang === 'ms';

  const [tab, setTab] = useState<BotPageTab>('CHAT');
  const [runMode, setRunMode] = useState<BotRunMode>('SIMULATOR');

  // Bot config state (never hardcoded secrets)
  const [botToken, setBotToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [allowedChatId, setAllowedChatId] = useState('');
  const [botUsername, setBotUsername] = useState('MicroControlSimESP32_bot');
  const [wifiSsid, setWifiSsid] = useState('WIFI_RUMAH');
  const [livePolling, setLivePolling] = useState(false);
  const [liveStatusMsg, setLiveStatusMsg] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const lastUpdateIdRef = useRef<number>(0);

  // Outputs & sensor simulation state
  const [outputs, setOutputs] = useState<EspBotOutputs>(DEFAULT_OUTPUTS);
  const outputsRef = useRef<EspBotOutputs>(outputs);
  const [telemetry, setTelemetry] = useState<BtRemoteTelemetrySnapshot | null>(null);

  // Custom commands (persisted in localStorage)
  const [commands, setCommands] = useState<CustomBotCommand[]>(() => loadSavedCommands());
  const [newCmdName, setNewCmdName] = useState('/kipas_on');
  const [newCmdGpio, setNewCmdGpio] = useState(19);
  const [newCmdAction, setNewCmdAction] = useState<CustomBotCommand['action']>('HIGH');
  const [newCmdReply, setNewCmdReply] = useState('Kipas berjaya dihidupkan!');
  const [newCmdShowInMenu, setNewCmdShowInMenu] = useState(true);
  const [editingCmdId, setEditingCmdId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    command: string;
    gpio: number;
    action: CustomBotCommand['action'];
    reply: string;
    showInMenu: boolean;
  } | null>(null);

  const quickMenuButtons = useMemo(() => buildQuickMenuButtons(commands), [commands]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_CMDS_STORAGE_KEY, JSON.stringify(commands));
    } catch {
      // ignore storage quota errors
    }
  }, [commands]);

  // Auto-alerts
  const [alertTempThreshold, setAlertTempThreshold] = useState(32);
  const [copiedCode, setCopiedCode] = useState(false);
  const [loadedToIde, setLoadedToIde] = useState(false);

  // Chat messages
  const [messages, setMessages] = useState<TelegramMessage[]>(() => [
    {
      id: 'welcome_1',
      sender: 'BOT',
      ts: Date.now(),
      text: isMs
        ? 'Selamat datang ke Bot Telegram ESP32! Tekan butang di bawah atau taip /start, /led_on, /led_off, /sensor_read, /status.'
        : 'Welcome to ESP32 Telegram Bot! Tap a button below or type /start, /led_on, /led_off, /sensor_read, /status.',
      buttons: buildQuickMenuButtons(loadSavedCommands()),
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    outputsRef.current = outputs;
  }, [outputs]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  useEffect(() => {
    const refresh = () => {
      try {
        setTelemetry(getBtRemoteTelemetrySnapshot());
      } catch {
        // ignore
      }
    };
    refresh();
    const id = window.setInterval(refresh, 1200);
    return () => window.clearInterval(id);
  }, [getBtRemoteTelemetrySnapshot]);

  const appendMsg = useCallback(
    (sender: TelegramMessage['sender'], text: string, buttons?: TelegramInlineBtn[][]) => {
      setMessages((prev) => [
        ...prev.slice(-120),
        {
          id: `${sender}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sender,
          text,
          ts: Date.now(),
          buttons,
        },
      ]);
    },
    []
  );

  const syncOutputsToVm = useCallback(
    (next: EspBotOutputs) => {
      applyBtRemoteInput('ESP32-TelegramBot', {
        switches: {
          led1: next.led1,
          led2: next.led2,
          led3: next.led3,
          relay1: next.relay1,
          relay2: next.relay2,
          buzzer: next.buzzer,
        },
        buttons: {},
        sliders: { pwm25: next.pwmDuty },
        potPct: Math.round((next.pwmDuty / 255) * 100),
        digitalPins: {
          '23': next.led1 ? 1 : 0,
          '22': next.led2 ? 1 : 0,
          '21': next.led3 ? 1 : 0,
          '19': next.relay1 ? 1 : 0,
          '18': next.relay2 ? 1 : 0,
          '25': next.buzzer ? 1 : 0,
        },
        analogPins: {
          '25': next.pwmDuty,
        },
      });
    },
    [applyBtRemoteInput]
  );

  const processTelegramCommand = useCallback(
    (rawText: string): { reply: string; buttons?: TelegramInlineBtn[][] } => {
      const cmdRaw = rawText.trim().split(/\s+/)[0].toLowerCase().split('@')[0];
      const cur = outputsRef.current;
      const next = { ...cur };

      const statusText = () =>
        isMs
          ? `Status ESP32 (${telemetry?.boardId || selectedBoard?.id || 'esp32'}):\n• LED1 (GPIO 23): ${
              next.led1 ? 'ON' : 'OFF'
            }\n• LED2 (GPIO 22): ${next.led2 ? 'ON' : 'OFF'}\n• LED3 (GPIO 21): ${
              next.led3 ? 'ON' : 'OFF'
            }\n• RELAY1 (GPIO 19): ${next.relay1 ? 'ON' : 'OFF'}\n• RELAY2 (GPIO 18): ${
              next.relay2 ? 'ON' : 'OFF'
            }\n• BUZZER (GPIO 25): ${next.buzzer ? 'ON' : 'OFF'} (PWM ${next.pwmDuty}/255)`
          : `ESP32 Status (${telemetry?.boardId || selectedBoard?.id || 'esp32'}):\n• LED1 (GPIO 23): ${
              next.led1 ? 'ON' : 'OFF'
            }\n• LED2 (GPIO 22): ${next.led2 ? 'ON' : 'OFF'}\n• LED3 (GPIO 21): ${
              next.led3 ? 'ON' : 'OFF'
            }\n• RELAY1 (GPIO 19): ${next.relay1 ? 'ON' : 'OFF'}\n• RELAY2 (GPIO 18): ${
              next.relay2 ? 'ON' : 'OFF'
            }\n• BUZZER (GPIO 25): ${next.buzzer ? 'ON' : 'OFF'} (PWM ${next.pwmDuty}/255)`;

      const sensorText = () =>
        isMs
          ? `Bacaan Sensor ESP32:\n• Suhu (DHT22): ${next.tempC.toFixed(1)} °C\n• Kelembapan: ${next.humidityPct}%\n• Jarak (HC-SR04): ${next.distanceCm} cm\n• Gerakan PIR: ${
              next.pirMotion ? 'DIKESAN' : 'TIADA'
            }\n• Arus Anggaran: ${(telemetry?.totalCurrentMa ?? 0).toFixed(1)} mA`
          : `ESP32 Sensor Telemetry:\n• Temp (DHT22): ${next.tempC.toFixed(1)} °C\n• Humidity: ${next.humidityPct}%\n• Distance (HC-SR04): ${next.distanceCm} cm\n• PIR Motion: ${
              next.pirMotion ? 'DETECTED' : 'CLEAR'
            }\n• Est. Current: ${(telemetry?.totalCurrentMa ?? 0).toFixed(1)} mA`;

      if (cmdRaw === '/start' || cmdRaw === '/menu' || cmdRaw === '/help') {
        return {
          reply: isMs
            ? `Hai! Saya @${botUsername}.\nGunakan butang di bawah atau taip arahan seperti /led_on, /led_off, /sensor_read, /status, /relay1_on, /all_off, /reboot.`
            : `Hi! I'm @${botUsername}.\nUse the buttons below or send commands like /led_on, /led_off, /sensor_read, /status, /relay1_on, /all_off, /reboot.`,
          buttons: quickMenuButtons,
        };
      }

      // Check configured / custom commands table first so user edits override defaults
      const matched = commands.find((c) => c.command.toLowerCase() === cmdRaw);
      if (matched) {
        if (matched.action === 'STATUS') {
          return { reply: statusText(), buttons: quickMenuButtons };
        }
        if (matched.action === 'SENSOR') {
          return { reply: sensorText() };
        }
        if (matched.action === 'ALL_ON') {
          next.led1 = true;
          next.led2 = true;
          next.led3 = true;
          next.relay1 = true;
          next.relay2 = true;
          next.buzzer = true;
          setOutputs(next);
          syncOutputsToVm(next);
          return {
            reply: isMs ? matched.replyMs : matched.replyEn,
            buttons: quickMenuButtons,
          };
        }
        if (matched.action === 'ALL_OFF') {
          next.led1 = false;
          next.led2 = false;
          next.led3 = false;
          next.relay1 = false;
          next.relay2 = false;
          next.buzzer = false;
          setOutputs(next);
          syncOutputsToVm(next);
          return {
            reply: isMs ? matched.replyMs : matched.replyEn,
            buttons: quickMenuButtons,
          };
        }

        const applyPin = (pin: number, action: CustomBotCommand['action']) => {
          const toggle = (v: boolean) => (action === 'HIGH' ? true : action === 'LOW' ? false : !v);
          if (pin === 23) next.led1 = toggle(next.led1);
          else if (pin === 22) next.led2 = toggle(next.led2);
          else if (pin === 21) next.led3 = toggle(next.led3);
          else if (pin === 19) next.relay1 = toggle(next.relay1);
          else if (pin === 18) next.relay2 = toggle(next.relay2);
          else if (pin === 25) next.buzzer = toggle(next.buzzer);
        };
        applyPin(matched.gpio, matched.action);
        setOutputs(next);
        syncOutputsToVm(next);
        return {
          reply: isMs ? matched.replyMs : matched.replyEn,
        };
      }

      if (cmdRaw === '/status') {
        return { reply: statusText(), buttons: quickMenuButtons };
      }

      if (cmdRaw === '/sensor' || cmdRaw === '/sensor_read') {
        return { reply: sensorText() };
      }

      if (cmdRaw === '/all_on') {
        next.led1 = true;
        next.led2 = true;
        next.led3 = true;
        next.relay1 = true;
        next.relay2 = true;
        next.buzzer = true;
        setOutputs(next);
        syncOutputsToVm(next);
        return {
          reply: isMs ? 'Semua output ESP32 (LED, Relay, Buzzer) = ON.' : 'All ESP32 outputs = ON.',
          buttons: quickMenuButtons,
        };
      }

      if (cmdRaw === '/all_off') {
        next.led1 = false;
        next.led2 = false;
        next.led3 = false;
        next.relay1 = false;
        next.relay2 = false;
        next.buzzer = false;
        setOutputs(next);
        syncOutputsToVm(next);
        return {
          reply: isMs
            ? 'Semua output ESP32 (LED, Relay, Buzzer) = OFF.'
            : 'All ESP32 outputs = OFF.',
          buttons: quickMenuButtons,
        };
      }

      if (cmdRaw === '/reboot') {
        const reset = { ...DEFAULT_OUTPUTS };
        setOutputs(reset);
        syncOutputsToVm(reset);
        return {
          reply: isMs
            ? 'ESP32 sedang dimulakan semula (reboot)... semua GPIO ditetapkan ke LOW.'
            : 'ESP32 rebooting... all GPIOs reset to LOW.',
        };
      }

      if (cmdRaw.startsWith('/pwm')) {
        const arg = Number(rawText.trim().split(/\s+/)[1]);
        if (!Number.isNaN(arg)) {
          const val = Math.max(0, Math.min(255, Math.round(arg)));
          next.pwmDuty = val;
          setOutputs(next);
          syncOutputsToVm(next);
          return {
            reply: isMs
              ? `PWM Buzzer (GPIO 25) ditetapkan ke ${val}/255.`
              : `Buzzer PWM (GPIO 25) set to ${val}/255.`,
          };
        }
      }

      return {
        reply: isMs
          ? `Arahan '${cmdRaw}' tidak dikenali. Taip /help untuk senarai arahan.`
          : `Unknown command '${cmdRaw}'. Type /help to see available commands.`,
        buttons: quickMenuButtons,
      };
    },
    [botUsername, commands, isMs, quickMenuButtons, selectedBoard?.id, syncOutputsToVm, telemetry]
  );

  const sendLiveTelegramMessage = useCallback(
    async (chatId: string | number, text: string) => {
      const cleanToken = botToken.trim();
      if (!cleanToken) return;
      try {
        await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
          }),
        });
      } catch {
        // handled at polling level
      }
    },
    [botToken]
  );

  const handleDispatchCommand = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;
      appendMsg('USER', trimmed);
      const { reply, buttons } = processTelegramCommand(trimmed);
      window.setTimeout(() => {
        appendMsg('BOT', reply, buttons);
      }, 120);
      if (runMode === 'LIVE_API' && allowedChatId.trim() && botToken.trim()) {
        void sendLiveTelegramMessage(allowedChatId.trim(), reply);
      }
    },
    [allowedChatId, appendMsg, botToken, processTelegramCommand, runMode, sendLiveTelegramMessage]
  );

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    handleDispatchCommand(chatInput);
    setChatInput('');
  };

  // Real Telegram Bot API polling (getMe + getUpdates)
  const handleToggleLivePolling = async () => {
    if (livePolling) {
      setLivePolling(false);
      setLiveStatusMsg(isMs ? 'Polling Telegram dihentikan.' : 'Telegram polling stopped.');
      return;
    }
    const cleanToken = botToken.trim();
    if (!cleanToken) {
      setLiveError(
        isMs
          ? 'Sila masukkan Bot Token daripada @BotFather dahulu.'
          : 'Please enter a Bot Token from @BotFather first.'
      );
      return;
    }
    setLiveError(null);
    setLiveStatusMsg(isMs ? 'Menguji token (getMe)...' : 'Verifying token (getMe)...');
    try {
      const resp = await fetch(`https://api.telegram.org/bot${cleanToken}/getMe`);
      const data = (await resp.json()) as {
        ok?: boolean;
        description?: string;
        result?: { username?: string };
      };
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.description || `HTTP ${resp.status}`);
      }
      if (data.result?.username) {
        setBotUsername(data.result.username);
      }
      setLivePolling(true);
      setLiveStatusMsg(
        isMs
          ? `Aktif sebagai @${data.result?.username || botUsername}`
          : `Connected as @${data.result?.username || botUsername}`
      );
      appendMsg(
        'ALERT',
        isMs
          ? `Mod Live Telegram aktif! Bot @${data.result?.username || botUsername} sedang mendengar mesej masuk.`
          : `Live Telegram mode active! Bot @${data.result?.username || botUsername} is listening for messages.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLiveError(
        isMs
          ? `Gagal sambung Telegram API: ${msg}. Jika disekat oleh CORS pelayar, gunakan kod .ino pada ESP32 atau Mod Simulator Tempatan.`
          : `Failed to connect Telegram API: ${msg}. If blocked by browser CORS, upload the .ino sketch to ESP32 or use Local Simulator mode.`
      );
      setLiveStatusMsg(null);
    }
  };

  useEffect(() => {
    if (!livePolling || !botToken.trim()) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const offsetParam = lastUpdateIdRef.current > 0 ? `?offset=${lastUpdateIdRef.current + 1}&timeout=1` : '?timeout=1';
        const resp = await fetch(
          `https://api.telegram.org/bot${botToken.trim()}/getUpdates${offsetParam}`
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          ok?: boolean;
          result?: Array<{
            update_id: number;
            message?: { chat?: { id: number }; text?: string; from?: { first_name?: string } };
          }>;
        };
        if (!data?.ok || !Array.isArray(data.result) || cancelled) return;
        for (const upd of data.result) {
          lastUpdateIdRef.current = Math.max(lastUpdateIdRef.current, upd.update_id);
          const chatId = upd.message?.chat?.id;
          const text = upd.message?.text;
          if (!chatId || !text) continue;
          if (allowedChatId.trim() && String(chatId) !== allowedChatId.trim()) {
            continue;
          }
          appendMsg('USER', `[${upd.message?.from?.first_name || chatId}] ${text}`);
          const { reply, buttons } = processTelegramCommand(text);
          appendMsg('BOT', reply, buttons);
          await sendLiveTelegramMessage(chatId, reply);
        }
      } catch (err) {
        if (!cancelled) {
          setLiveError(
            isMs
              ? `Ralat polling: ${err instanceof Error ? err.message : String(err)}`
              : `Polling error: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    };
    const id = window.setInterval(() => {
      void poll();
    }, 2800);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [allowedChatId, appendMsg, botToken, isMs, livePolling, processTelegramCommand, sendLiveTelegramMessage]);

  const handleTriggerAlert = (kind: 'TEMP' | 'PIR' | 'SOS') => {
    let text = '';
    if (kind === 'TEMP') {
      const hot = Math.max(alertTempThreshold + 2.3, outputs.tempC);
      setOutputs((p) => ({ ...p, tempC: hot }));
      text = isMs
        ? `AMARAN SUHU TINGGI! DHT22 membaca ${hot.toFixed(1)} °C (had ${alertTempThreshold} °C).`
        : `HIGH TEMP ALERT! DHT22 reads ${hot.toFixed(1)} °C (limit ${alertTempThreshold} °C).`;
    } else if (kind === 'PIR') {
      setOutputs((p) => ({ ...p, pirMotion: true }));
      text = isMs
        ? 'AMARAN GERAKAN: Sensor PIR mengesan pergerakan!'
        : 'MOTION ALERT: PIR sensor detected movement!';
    } else {
      setOutputs((p) => ({ ...p, buzzer: true }));
      syncOutputsToVm({ ...outputs, buzzer: true });
      text = isMs
        ? 'AMARAN KECEMASAN: Butang SOS ditekan. Buzzer GPIO 25 dihidupkan.'
        : 'EMERGENCY ALERT: SOS button pressed. Buzzer GPIO 25 enabled.';
    }
    appendMsg('ALERT', text);
    if (runMode === 'LIVE_API' && allowedChatId.trim() && botToken.trim()) {
      void sendLiveTelegramMessage(allowedChatId.trim(), text);
    }
  };

  const handleAddCustomCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCmdName.trim().toLowerCase().replace(/\s+/g, '_');
    if (!cleaned) return;
    const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
    const desc = isPinAction(newCmdAction)
      ? `GPIO ${newCmdGpio} → ${newCmdAction}`
      : newCmdAction;
    const entry: CustomBotCommand = {
      id: `custom_${Date.now()}`,
      command: normalized,
      descriptionMs: desc,
      descriptionEn: desc,
      gpio: isPinAction(newCmdAction) ? newCmdGpio : 0,
      action: newCmdAction,
      replyMs: newCmdReply.trim() || `${normalized} dilaksanakan.`,
      replyEn: newCmdReply.trim() || `${normalized} executed.`,
      showInMenu: newCmdShowInMenu,
    };
    setCommands((prev) => [...prev.filter((c) => c.command.toLowerCase() !== normalized), entry]);
    setNewCmdName('');
  };

  const handleApplyPresetToForm = (preset: (typeof COMMAND_PRESETS)[number]) => {
    setNewCmdName(preset.command);
    setNewCmdGpio(preset.gpio || 23);
    setNewCmdAction(preset.action);
    setNewCmdReply(isMs ? preset.replyMs : preset.replyEn);
    setNewCmdShowInMenu(true);
  };

  const handleStartEditCommand = (cmd: CustomBotCommand) => {
    setEditingCmdId(cmd.id);
    setEditDraft({
      command: cmd.command,
      gpio: cmd.gpio || 23,
      action: cmd.action,
      reply: isMs ? cmd.replyMs : cmd.replyEn,
      showInMenu: Boolean(cmd.showInMenu),
    });
  };

  const handleSaveEditCommand = () => {
    if (!editingCmdId || !editDraft) return;
    const cleaned = editDraft.command.trim().toLowerCase().replace(/\s+/g, '_');
    if (!cleaned) return;
    const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
    const desc = isPinAction(editDraft.action)
      ? `GPIO ${editDraft.gpio} → ${editDraft.action}`
      : editDraft.action;
    setCommands((prev) =>
      prev.map((c) =>
        c.id === editingCmdId
          ? {
              ...c,
              command: normalized,
              gpio: isPinAction(editDraft.action) ? editDraft.gpio : 0,
              action: editDraft.action,
              descriptionMs: desc,
              descriptionEn: desc,
              replyMs: isMs ? editDraft.reply.trim() || c.replyMs : c.replyMs,
              replyEn: !isMs ? editDraft.reply.trim() || c.replyEn : editDraft.reply.trim() || c.replyEn,
              showInMenu: editDraft.showInMenu,
            }
          : c
      )
    );
    setEditingCmdId(null);
    setEditDraft(null);
  };

  const handleToggleCommandMenu = (id: string) => {
    setCommands((prev) =>
      prev.map((c) => (c.id === id ? { ...c, showInMenu: !c.showInMenu } : c))
    );
  };

  const generatedInoCode = useMemo(() => {
    const customBlocks = commands
      .filter((c) => !c.builtin)
      .map((c) => {
        const safeReply = c.replyMs.replace(/"/g, '\\"');
        if (c.action === 'SENSOR') {
          return `    else if (text == "${c.command}") {
      bot.sendMessage(chat_id, readSensorReport(), "");
    }`;
        }
        if (c.action === 'STATUS') {
          return `    else if (text == "${c.command}") {
      bot.sendMessage(chat_id, readStatusReport(), "");
    }`;
        }
        if (c.action === 'ALL_ON') {
          return `    else if (text == "${c.command}") {
      digitalWrite(PIN_LED1, HIGH); digitalWrite(PIN_LED2, HIGH); digitalWrite(PIN_LED3, HIGH);
      digitalWrite(PIN_RELAY1, HIGH); digitalWrite(PIN_RELAY2, HIGH); digitalWrite(PIN_BUZZER, HIGH);
      bot.sendMessage(chat_id, "${safeReply}", "");
    }`;
        }
        if (c.action === 'ALL_OFF') {
          return `    else if (text == "${c.command}") {
      digitalWrite(PIN_LED1, LOW); digitalWrite(PIN_LED2, LOW); digitalWrite(PIN_LED3, LOW);
      digitalWrite(PIN_RELAY1, LOW); digitalWrite(PIN_RELAY2, LOW); digitalWrite(PIN_BUZZER, LOW);
      bot.sendMessage(chat_id, "${safeReply}", "");
    }`;
        }
        const pinExpr =
          c.action === 'HIGH' ? 'HIGH' : c.action === 'LOW' ? 'LOW' : `!digitalRead(${c.gpio})`;
        return `    else if (text == "${c.command}") {
      digitalWrite(${c.gpio}, ${pinExpr});
      bot.sendMessage(chat_id, "${safeReply}", "");
    }`;
      })
      .join('\n');

    return `#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <UniversalTelegramBot.h>
#include <ArduinoJson.h>

// Tetapan Wi-Fi & Bot Telegram (isi maklumat anda)
const char* WIFI_SSID     = "${wifiSsid || 'WIFI_ANDA'}";
const char* WIFI_PASSWORD = "PASSWORD_WIFI_ANDA";
#define BOT_TOKEN "MASUKKAN_TOKEN_BOTFATHER_ANDA"
#define ALLOWED_CHAT_ID "${allowedChatId || 'CHAT_ID_ANDA'}"

// Pemetaan Pin ESP32 (serasi Simulator MicroControlSim)
const int PIN_LED1   = 23;
const int PIN_LED2   = 22;
const int PIN_LED3   = 21;
const int PIN_RELAY1 = 19;
const int PIN_RELAY2 = 18;
const int PIN_BUZZER = 25;

WiFiClientSecure secured_client;
UniversalTelegramBot bot(BOT_TOKEN, secured_client);
unsigned long lastPollMs = 0;
const unsigned long POLL_INTERVAL_MS = 1000;

String readStatusReport() {
  return "L1:" + String(digitalRead(PIN_LED1)) +
         " L2:" + String(digitalRead(PIN_LED2)) +
         " L3:" + String(digitalRead(PIN_LED3)) +
         " R1:" + String(digitalRead(PIN_RELAY1)) +
         " R2:" + String(digitalRead(PIN_RELAY2)) +
         " BZ:" + String(digitalRead(PIN_BUZZER));
}

String readSensorReport() {
  // Gantikan dengan bacaan sensor sebenar (DHT22 / HC-SR04 / PIR)
  return "Suhu: 27.4 C | Kelembapan: 62% | Jarak: 48 cm";
}

void handleTelegramMessages(int count) {
  for (int i = 0; i < count; i++) {
    String chat_id = String(bot.messages[i].chat_id);
    String text    = bot.messages[i].text;
    if (String(ALLOWED_CHAT_ID).length() > 0 && chat_id != ALLOWED_CHAT_ID) {
      bot.sendMessage(chat_id, "Akses ditolak.", "");
      continue;
    }

    if (text == "/start" || text == "/help") {
      String menu = "Bot ESP32 Sedia!\\n";
      menu += "/led_on /led_off /sensor_read\\n";
      menu += "/led1_on /led1_off\\n";
      menu += "/led2_on /led2_off\\n";
      menu += "/led3_on /led3_off\\n";
      menu += "/relay1_on /relay1_off\\n";
      menu += "/relay2_on /relay2_off\\n";
      menu += "/buzzer_on /buzzer_off\\n";
      menu += "/all_on /all_off /status";
      bot.sendMessage(chat_id, menu, "");
    }
    else if (text == "/led_on")      { digitalWrite(PIN_LED1, HIGH);   bot.sendMessage(chat_id, "LED Utama ON", ""); }
    else if (text == "/led_off")     { digitalWrite(PIN_LED1, LOW);    bot.sendMessage(chat_id, "LED Utama OFF", ""); }
    else if (text == "/sensor_read" || text == "/sensor") { bot.sendMessage(chat_id, readSensorReport(), ""); }
    else if (text == "/led1_on")     { digitalWrite(PIN_LED1, HIGH);   bot.sendMessage(chat_id, "LED1 ON", ""); }
    else if (text == "/led1_off")    { digitalWrite(PIN_LED1, LOW);    bot.sendMessage(chat_id, "LED1 OFF", ""); }
    else if (text == "/led2_on")     { digitalWrite(PIN_LED2, HIGH);   bot.sendMessage(chat_id, "LED2 ON", ""); }
    else if (text == "/led2_off")    { digitalWrite(PIN_LED2, LOW);    bot.sendMessage(chat_id, "LED2 OFF", ""); }
    else if (text == "/led3_on")     { digitalWrite(PIN_LED3, HIGH);   bot.sendMessage(chat_id, "LED3 ON", ""); }
    else if (text == "/led3_off")    { digitalWrite(PIN_LED3, LOW);    bot.sendMessage(chat_id, "LED3 OFF", ""); }
    else if (text == "/relay1_on")   { digitalWrite(PIN_RELAY1, HIGH); bot.sendMessage(chat_id, "RELAY1 ON", ""); }
    else if (text == "/relay1_off")  { digitalWrite(PIN_RELAY1, LOW);  bot.sendMessage(chat_id, "RELAY1 OFF", ""); }
    else if (text == "/relay2_on")   { digitalWrite(PIN_RELAY2, HIGH); bot.sendMessage(chat_id, "RELAY2 ON", ""); }
    else if (text == "/relay2_off")  { digitalWrite(PIN_RELAY2, LOW);  bot.sendMessage(chat_id, "RELAY2 OFF", ""); }
    else if (text == "/buzzer_on")   { digitalWrite(PIN_BUZZER, HIGH); bot.sendMessage(chat_id, "BUZZER ON", ""); }
    else if (text == "/buzzer_off")  { digitalWrite(PIN_BUZZER, LOW);  bot.sendMessage(chat_id, "BUZZER OFF", ""); }
    else if (text == "/all_on") {
      digitalWrite(PIN_LED1, HIGH); digitalWrite(PIN_LED2, HIGH); digitalWrite(PIN_LED3, HIGH);
      digitalWrite(PIN_RELAY1, HIGH); digitalWrite(PIN_RELAY2, HIGH); digitalWrite(PIN_BUZZER, HIGH);
      bot.sendMessage(chat_id, "Semua output ON", "");
    }
    else if (text == "/all_off") {
      digitalWrite(PIN_LED1, LOW); digitalWrite(PIN_LED2, LOW); digitalWrite(PIN_LED3, LOW);
      digitalWrite(PIN_RELAY1, LOW); digitalWrite(PIN_RELAY2, LOW); digitalWrite(PIN_BUZZER, LOW);
      bot.sendMessage(chat_id, "Semua output OFF", "");
    }
    else if (text == "/status") {
      bot.sendMessage(chat_id, readStatusReport(), "");
    }
${customBlocks}
  }
}

void setup() {
  Serial.begin(115200);
  int pins[] = { PIN_LED1, PIN_LED2, PIN_LED3, PIN_RELAY1, PIN_RELAY2, PIN_BUZZER };
  for (int i = 0; i < 6; i++) {
    pinMode(pins[i], OUTPUT);
    digitalWrite(pins[i], LOW);
  }

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  secured_client.setInsecure(); // Untuk ujian mudah; guna sijil root CA untuk produksi
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\\nWiFi tersambung! IP: " + WiFi.localIP().toString());
}

void loop() {
  if (millis() - lastPollMs > POLL_INTERVAL_MS) {
    int count = bot.getUpdates(bot.last_message_received + 1);
    while (count) {
      handleTelegramMessages(count);
      count = bot.getUpdates(bot.last_message_received + 1);
    }
    lastPollMs = millis();
  }
}
`;
  }, [allowedChatId, commands, wifiSsid]);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(generatedInoCode).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleLoadCodeToIde = () => {
    updateFileCode(state.activeFileIndex, generatedInoCode);
    setLoadedToIde(true);
    window.setTimeout(() => setLoadedToIde(false), 1600);
    setActiveScreen('IDE');
  };

  const outputTiles = [
    { label: 'LED1', pin: 'GPIO 23', on: outputs.led1, cmdOn: '/led1_on', cmdOff: '/led1_off', icon: Lightbulb },
    { label: 'LED2', pin: 'GPIO 22', on: outputs.led2, cmdOn: '/led2_on', cmdOff: '/led2_off', icon: Lightbulb },
    { label: 'LED3', pin: 'GPIO 21', on: outputs.led3, cmdOn: '/led3_on', cmdOff: '/led3_off', icon: Lightbulb },
    { label: 'RELAY1', pin: 'GPIO 19', on: outputs.relay1, cmdOn: '/relay1_on', cmdOff: '/relay1_off', icon: Power },
    { label: 'RELAY2', pin: 'GPIO 18', on: outputs.relay2, cmdOn: '/relay2_on', cmdOff: '/relay2_off', icon: Power },
    { label: 'BUZZER', pin: `GPIO 25 · ${outputs.pwmDuty}`, on: outputs.buzzer, cmdOn: '/buzzer_on', cmdOff: '/buzzer_off', icon: Bell },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--ide-app-bg)] text-[var(--ide-fg)]">
      {/* Header */}
      <header className="shrink-0 h-14 px-3 sm:px-4 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setActiveScreen('IDE')}
            className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{isMs ? 'Kembali IDE' : 'Back to IDE'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('MAIN_MENU')}
            aria-label={isMs ? 'Menu Utama' : 'Main Menu'}
            title={isMs ? 'Menu Utama' : 'Main Menu'}
            className="h-9 w-9 rounded-lg border border-[var(--ide-border-subtle)] hover:bg-slate-200/70 dark:hover:bg-slate-800/70 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
          <div className="min-w-0 pl-1">
            <h1 className="text-sm sm:text-base font-bold truncate leading-tight flex items-center gap-2">
              <Bot className="w-4 h-4 text-sky-500 shrink-0" />
              <span className="truncate">
                {isMs ? 'Bot Telegram ESP32' : 'ESP32 Telegram Bot'}
              </span>
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden md:block">
              {isMs
                ? 'Uji arahan Telegram, amaran sensor & jana kod UniversalTelegramBot untuk ESP32'
                : 'Test Telegram commands, sensor alerts & generate UniversalTelegramBot ESP32 sketches'}
            </p>
          </div>
        </div>

        {/* Segmented Tabs + Quick Link to Laptop BT */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="tablist"
            aria-label="Telegram bot sections"
            className="flex items-center p-1 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]"
          >
            {(
              [
                ['CHAT', isMs ? 'Chat Bot' : 'Bot Chat', Send],
                ['COMMANDS', isMs ? 'Arahan' : 'Commands', Sliders],
                ['ARDUINO_CODE', isMs ? 'Kod .ino' : '.ino Code', FileCode2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  tab === id
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setActiveScreen('BLUETOOTH_LAPTOP')}
            title={isMs ? 'Buka Simulator Laptop Bluetooth' : 'Open Bluetooth Laptop Simulator'}
            className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bluetooth className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
            <span className="hidden lg:inline">{isMs ? 'Laptop BT' : 'BT Laptop'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 lg:p-5">
        {tab === 'CHAT' && (
          <div className="max-w-[1400px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.9fr)] gap-4 items-stretch">
            {/* LEFT: Telegram Chat Simulator */}
            <section className="flex flex-col rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-md overflow-hidden min-h-[540px] max-h-[78vh]">
              {/* Telegram-style header */}
              <div className="px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-sky-600 text-white flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-tight truncate">
                      @{botUsername}
                    </div>
                    <div className="text-[11px] text-sky-100 truncate">
                      {runMode === 'LIVE_API'
                        ? livePolling
                          ? isMs
                            ? 'Live Polling Aktif'
                            : 'Live Polling Active'
                          : isMs
                          ? 'Mod API Sebenar (Menunggu)'
                          : 'Live API Mode (Idle)'
                        : isMs
                        ? 'Simulator Tempatan (Luar Talian)'
                        : 'Local Simulator (Offline)'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-sky-700/80 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRunMode('SIMULATOR');
                      setLivePolling(false);
                    }}
                    className={`h-7 px-2 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                      runMode === 'SIMULATOR' ? 'bg-white text-sky-700' : 'text-sky-100'
                    }`}
                  >
                    {isMs ? 'Simulasi' : 'Simulator'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRunMode('LIVE_API')}
                    className={`h-7 px-2 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                      runMode === 'LIVE_API' ? 'bg-white text-sky-700' : 'text-sky-100'
                    }`}
                  >
                    Live API
                  </button>
                </div>
              </div>

              {/* Optional Live Telegram Token Bar */}
              {runMode === 'LIVE_API' && (
                <div className="p-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-2">
                    <div className="relative flex items-center">
                      <input
                        type={showToken ? 'text' : 'password'}
                        value={botToken}
                        onChange={(e) => setBotToken(e.target.value)}
                        placeholder="Bot Token (@BotFather)"
                        className="w-full h-8 pl-2.5 pr-8 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken((v) => !v)}
                        aria-label={showToken ? 'Hide token' : 'Show token'}
                        className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={allowedChatId}
                      onChange={(e) => setAllowedChatId(e.target.value)}
                      placeholder="Chat ID (opsyenal)"
                      className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] font-mono-code text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleToggleLivePolling()}
                      className={`h-8 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        livePolling
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {livePolling ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                      <span>
                        {livePolling ? (isMs ? 'Henti' : 'Stop') : isMs ? 'Uji & Mula' : 'Test & Start'}
                      </span>
                    </button>
                  </div>
                  {liveStatusMsg && (
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-300">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{liveStatusMsg}</span>
                    </div>
                  )}
                  {liveError && (
                    <div className="flex items-start gap-1.5 text-[11px] text-rose-600 dark:text-rose-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{liveError}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 bg-slate-100/80 dark:bg-slate-950/60">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.sender === 'USER' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-3.5 py-2 text-xs whitespace-pre-wrap leading-relaxed shadow-sm ${
                        m.sender === 'USER'
                          ? 'bg-sky-600 text-white rounded-br-sm'
                          : m.sender === 'ALERT'
                          ? 'bg-amber-500/15 border border-amber-500/45 text-amber-800 dark:text-amber-200 rounded-bl-sm'
                          : 'bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[var(--ide-fg)] rounded-bl-sm'
                      }`}
                    >
                      {m.sender === 'ALERT' && (
                        <div className="text-[10px] font-bold uppercase tracking-wide mb-0.5">
                          {isMs ? 'Notifikasi ESP32' : 'ESP32 Notification'}
                        </div>
                      )}
                      <div>{m.text}</div>
                      <div
                        className={`text-[9.5px] font-mono-code tabular-nums mt-1 text-right ${
                          m.sender === 'USER' ? 'text-sky-100' : 'text-slate-400'
                        }`}
                      >
                        {formatClock(m.ts)}
                      </div>
                    </div>

                    {/* Inline Keyboard Markup */}
                    {m.buttons && m.buttons.length > 0 && (
                      <div className="mt-1.5 space-y-1 max-w-[92%] sm:max-w-[82%]">
                        {m.buttons.map((row, rIdx) => (
                          <div key={rIdx} className="flex flex-wrap gap-1">
                            {row.map((btn) => (
                              <button
                                key={`${m.id}_${btn.command}`}
                                type="button"
                                onClick={() => handleDispatchCommand(btn.command)}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--ide-panel-surface)] hover:bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input Bar */}
              <form
                onSubmit={handleChatSubmit}
                className="p-2.5 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => handleDispatchCommand('/menu')}
                  className="h-9 px-2.5 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:border-sky-500 text-xs font-mono-code font-semibold shrink-0 cursor-pointer"
                >
                  /menu
                </button>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    isMs
                      ? 'Taip arahan (cth: /led_on, /led_off, /sensor_read, /status)...'
                      : 'Type command (e.g. /led_on, /led_off, /sensor_read, /status)...'
                  }
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Hantar' : 'Send'}</span>
                </button>
              </form>
            </section>

            {/* RIGHT: ESP32 State & Sensor Alert Triggers */}
            <aside className="flex flex-col gap-3.5">
              {/* Live ESP32 Outputs */}
              <div className="rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-3 shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-sky-500" />
                    <span>{isMs ? 'Papan ESP32 (Sasaran Bot)' : 'ESP32 Board (Bot Target)'}</span>
                  </h2>
                  <span className="text-[10.5px] font-mono-code tabular-nums text-slate-500 flex items-center gap-1">
                    <Zap className="w-3 h-3 text-amber-500" />
                    {(telemetry?.totalCurrentMa ?? 0).toFixed(1)} mA
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {outputTiles.map((tile) => {
                    const Icon = tile.icon;
                    return (
                      <button
                        key={tile.label}
                        type="button"
                        onClick={() => handleDispatchCommand(tile.on ? tile.cmdOff : tile.cmdOn)}
                        className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          tile.on
                            ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[var(--ide-app-bg)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-sky-500/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-none">{tile.label}</div>
                            <div className="text-[10px] font-mono-code tabular-nums opacity-75 mt-0.5 truncate">
                              {tile.pin}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono-code font-bold shrink-0">
                          {tile.on ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* PWM slider */}
                <div className="pt-2 border-t border-[var(--ide-border-subtle)] space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-semibold">PWM Buzzer (GPIO 25)</span>
                    <span className="font-mono-code tabular-nums font-bold">
                      {outputs.pwmDuty}/255
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={255}
                    value={outputs.pwmDuty}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const next = { ...outputs, pwmDuty: val };
                      setOutputs(next);
                      syncOutputsToVm(next);
                    }}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </div>
              </div>

              {/* Simulated Sensors & Push Alerts */}
              <div className="rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-4 space-y-3 shadow-md">
                <h2 className="text-xs font-bold flex items-center gap-1.5">
                  <Thermometer className="w-4 h-4 text-amber-500" />
                  <span>
                    {isMs ? 'Sensor & Amaran Automatik Telegram' : 'Sensors & Telegram Push Alerts'}
                  </span>
                </h2>
                <div className="grid grid-cols-3 gap-2 text-center font-mono-code tabular-nums">
                  <div className="p-2 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)]">
                    <div className="text-[9.5px] text-slate-500">DHT22</div>
                    <div className="text-xs font-bold">{outputs.tempC.toFixed(1)}°C</div>
                  </div>
                  <div className="p-2 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)]">
                    <div className="text-[9.5px] text-slate-500">RH</div>
                    <div className="text-xs font-bold">{outputs.humidityPct}%</div>
                  </div>
                  <div className="p-2 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)]">
                    <div className="text-[9.5px] text-slate-500">SR04</div>
                    <div className="text-xs font-bold">{outputs.distanceCm}cm</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-500 shrink-0">
                    {isMs ? 'Ubah Suhu:' : 'Adjust Temp:'}
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={55}
                    step={0.5}
                    value={outputs.tempC}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setOutputs((p) => ({ ...p, tempC: val }));
                    }}
                    className="flex-1 accent-amber-500 cursor-pointer"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTriggerAlert('TEMP')}
                    className="h-8 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    {isMs ? 'Amaran Suhu' : 'Temp Alert'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerAlert('PIR')}
                    className="h-8 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-700 dark:text-sky-300 text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    {isMs ? 'Amaran PIR' : 'PIR Alert'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerAlert('SOS')}
                    className="h-8 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    {isMs ? 'SOS Buzzer' : 'SOS Buzzer'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveScreen('IDE')}
                  className="w-full h-9 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] hover:border-sky-500 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wifi className="w-3.5 h-3.5 text-sky-500" />
                  <span>{isMs ? 'Lihat Litar ESP32 di IDE' : 'View ESP32 Circuit in IDE'}</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {tab === 'COMMANDS' && (
          <div className="max-w-4xl mx-auto space-y-4">
            <form
              onSubmit={handleAddCustomCommand}
              className="p-4 rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-sky-500" />
                  {isMs ? 'Tambah Arahan Bot Telegram Tersuai' : 'Add Custom Telegram Bot Command'}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] text-slate-500">
                    {isMs ? 'Praset:' : 'Presets:'}
                  </span>
                  {COMMAND_PRESETS.map((preset) => (
                    <button
                      key={preset.command}
                      type="button"
                      onClick={() => handleApplyPresetToForm(preset)}
                      className="px-2 py-0.5 rounded-md border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 font-mono-code text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {preset.command}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[150px_110px_130px_1fr_auto] gap-2">
                <input
                  type="text"
                  value={newCmdName}
                  onChange={(e) => setNewCmdName(e.target.value)}
                  placeholder="/led_on"
                  className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code text-xs"
                />
                <select
                  value={newCmdGpio}
                  disabled={!isPinAction(newCmdAction)}
                  onChange={(e) => setNewCmdGpio(Number(e.target.value))}
                  className="h-9 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code text-xs disabled:opacity-45"
                >
                  {[23, 22, 21, 19, 18, 25].map((p) => (
                    <option key={p} value={p}>
                      GPIO {p}
                    </option>
                  ))}
                </select>
                <select
                  value={newCmdAction}
                  onChange={(e) => setNewCmdAction(e.target.value as CustomBotCommand['action'])}
                  className="h-9 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code text-xs"
                >
                  <option value="HIGH">HIGH (ON)</option>
                  <option value="LOW">LOW (OFF)</option>
                  <option value="TOGGLE">TOGGLE</option>
                  <option value="SENSOR">SENSOR READ</option>
                  <option value="STATUS">STATUS GPIO</option>
                  <option value="ALL_ON">ALL ON</option>
                  <option value="ALL_OFF">ALL OFF</option>
                </select>
                <input
                  type="text"
                  value={newCmdReply}
                  onChange={(e) => setNewCmdReply(e.target.value)}
                  placeholder={isMs ? 'Balasan mesej bot...' : 'Bot reply message...'}
                  className="h-9 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] text-xs"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {isMs ? 'Simpan' : 'Save'}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-2 border-t border-[var(--ide-border-subtle)]">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newCmdShowInMenu}
                    onChange={(e) => setNewCmdShowInMenu(e.target.checked)}
                    className="accent-sky-600"
                  />
                  <span>
                    {isMs
                      ? 'Papar sebagai butang dalam Menu Chat Telegram'
                      : 'Show as button in Telegram Chat menu'}
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">
                    {isMs ? 'Had Amaran Suhu DHT22:' : 'DHT22 Temp Alert Threshold:'}
                  </span>
                  <input
                    type="number"
                    min={15}
                    max={80}
                    value={alertTempThreshold}
                    onChange={(e) => setAlertTempThreshold(Number(e.target.value) || 32)}
                    className="w-16 h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code tabular-nums text-xs"
                  />
                  <span className="font-mono-code text-slate-500">°C</span>
                </div>
              </div>
            </form>

            <div className="rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between text-xs font-bold">
                <span>
                  {isMs
                    ? `Senarai Arahan Aktif (${commands.length})`
                    : `Active Commands (${commands.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCommands(DEFAULT_CUSTOM_COMMANDS);
                    setEditingCmdId(null);
                    setEditDraft(null);
                  }}
                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-300 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{isMs ? 'Set Semula' : 'Reset'}</span>
                </button>
              </div>
              <div className="divide-y divide-[var(--ide-border-subtle)]">
                {commands.map((c) => {
                  const isEditing = editingCmdId === c.id && editDraft !== null;
                  if (isEditing && editDraft) {
                    return (
                      <div key={c.id} className="px-4 py-3 bg-sky-500/5 space-y-2 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[140px_105px_125px_1fr] gap-2">
                          <input
                            type="text"
                            value={editDraft.command}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, command: e.target.value })
                            }
                            className="h-8 px-2 rounded-lg border border-sky-500/50 bg-[var(--ide-app-bg)] font-mono-code text-xs"
                          />
                          <select
                            value={editDraft.gpio}
                            disabled={!isPinAction(editDraft.action)}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, gpio: Number(e.target.value) })
                            }
                            className="h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code text-xs disabled:opacity-45"
                          >
                            {[23, 22, 21, 19, 18, 25].map((p) => (
                              <option key={p} value={p}>
                                GPIO {p}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editDraft.action}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                action: e.target.value as CustomBotCommand['action'],
                              })
                            }
                            className="h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code text-xs"
                          >
                            <option value="HIGH">HIGH (ON)</option>
                            <option value="LOW">LOW (OFF)</option>
                            <option value="TOGGLE">TOGGLE</option>
                            <option value="SENSOR">SENSOR READ</option>
                            <option value="STATUS">STATUS GPIO</option>
                            <option value="ALL_ON">ALL ON</option>
                            <option value="ALL_OFF">ALL OFF</option>
                          </select>
                          <input
                            type="text"
                            value={editDraft.reply}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, reply: e.target.value })
                            }
                            className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editDraft.showInMenu}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, showInMenu: e.target.checked })
                              }
                              className="accent-sky-600"
                            />
                            <span>{isMs ? 'Papar dalam Menu Chat' : 'Show in Chat menu'}</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleSaveEditCommand}
                              className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="w-3 h-3" />
                              <span>{isMs ? 'Simpan' : 'Save'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCmdId(null);
                                setEditDraft(null);
                              }}
                              className="h-7 px-2.5 rounded-md border border-[var(--ide-border-subtle)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>{isMs ? 'Batal' : 'Cancel'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={c.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-code font-bold text-sky-600 dark:text-sky-300">
                            {c.command}
                          </span>
                          <span className="font-mono-code text-[11px] text-slate-500">
                            {isPinAction(c.action) ? `GPIO ${c.gpio} → ${c.action}` : c.action}
                          </span>
                          {!c.builtin && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9.5px] font-bold">
                              {isMs ? 'TERSUAI' : 'CUSTOM'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {isMs ? c.replyMs : c.replyEn}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleCommandMenu(c.id)}
                          className={`h-7 px-2 rounded-md border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                            c.showInMenu
                              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-[var(--ide-border-subtle)] text-slate-500 hover:border-sky-500/40'
                          }`}
                        >
                          {c.showInMenu ? (isMs ? 'Dalam Menu' : 'In Menu') : isMs ? '+ Menu' : '+ Menu'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditCommand(c)}
                          className="h-7 px-2 rounded-md border border-[var(--ide-border-subtle)] hover:border-sky-500/50 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          aria-label={isMs ? 'Sunting arahan' : 'Edit command'}
                        >
                          <Pencil className="w-3 h-3" />
                          <span className="hidden sm:inline">{isMs ? 'Sunting' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleDispatchCommand(c.command);
                            setTab('CHAT');
                          }}
                          className="h-7 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 text-[11px] font-semibold cursor-pointer"
                        >
                          {isMs ? 'Uji' : 'Test'}
                        </button>
                        {!c.builtin && (
                          <button
                            type="button"
                            onClick={() => setCommands((prev) => prev.filter((x) => x.id !== c.id))}
                            className="h-7 w-7 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 flex items-center justify-center cursor-pointer"
                            aria-label={isMs ? 'Padam arahan' : 'Delete command'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'ARDUINO_CODE' && (
          <div className="max-w-4xl mx-auto space-y-3">
            <div className="p-3.5 rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Code2 className="w-4 h-4 text-sky-500" />
                <span className="font-bold">
                  {isMs ? 'Kod ESP32 UniversalTelegramBot (.ino)' : 'ESP32 UniversalTelegramBot Sketch (.ino)'}
                </span>
                <input
                  type="text"
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  placeholder="Wi-Fi SSID"
                  className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] font-mono-code text-[11px]"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="h-8 px-3 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] hover:border-sky-500 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? (isMs ? 'Disalin' : 'Copied') : isMs ? 'Salin Kod' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadCodeToIde}
                  className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {loadedToIde ? <Check className="w-3.5 h-3.5" /> : <FileCode2 className="w-3.5 h-3.5" />}
                  <span>{isMs ? 'Muat ke Editor IDE' : 'Load into IDE Editor'}</span>
                </button>
              </div>
            </div>
            <pre className="p-4 rounded-2xl border border-slate-800 bg-slate-950 text-emerald-300 text-[11.5px] font-mono-code overflow-x-auto leading-relaxed">
              {generatedInoCode}
            </pre>
            <p className="text-[11px] text-slate-500 px-1">
              {isMs
                ? 'Nota: Pasang library "UniversalTelegramBot" dan "ArduinoJson" dalam Pengurus Library MicroControlSim sebelum memuat naik ke papan ESP32 fizikal.'
                : 'Note: Install "UniversalTelegramBot" and "ArduinoJson" from the MicroControlSim Library Manager before uploading to a physical ESP32 board.'}
            </p>
          </div>
        )}
      </main>
    </div>
  );
};
export default Esp32TelegramBotPage;
