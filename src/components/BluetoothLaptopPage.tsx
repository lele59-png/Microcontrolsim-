import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Bell,
  Bluetooth,
  BluetoothConnected,
  BluetoothSearching,
  Check,
  Copy,
  Cpu,
  Home,
  Laptop,
  Lightbulb,
  Mic,
  MicOff,
  MousePointer2,
  PlugZap,
  Power,
  Radio,
  RefreshCw,
  Send,
  Sliders,
  Smartphone,
  Terminal,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  BluetoothRemoteClientController,
  getBtRuntimePlatform,
  isWebBluetoothSupported,
  type BtComPortInfo,
  type BtDiscoveredDevice,
} from '../hardware/bluetoothRemoteClient';
import {
  createBtPacket,
  createMcsWpEnvelope,
  encodeMcsWpFrame,
} from '../hardware/bluetoothRemoteProtocol';
import { useIde } from '../state/useIdeStore';
import type {
  BtRemoteClientInfo,
  BtRemoteSensorPayload,
  BtRemoteTelemetrySnapshot,
} from '../types/models';
import { BluetoothRemoteModal } from './BluetoothRemoteModal';

type PageTab = 'SIMULATOR_LAPTOP' | 'WIRELESS_LAB';
type PhoneTxTransport = 'VIRTUAL' | 'WIFI_WS' | 'RFCOMM' | 'BLE';
type AtLineEnding = 'CRLF' | 'LF' | 'CR' | 'NONE';

interface ConsoleEntry {
  id: string;
  ts: number;
  dir: 'TX' | 'RX' | 'SYS';
  text: string;
}

interface AtLogEntry {
  id: string;
  ts: number;
  dir: 'TX' | 'RX' | 'SYS';
  text: string;
  ending?: AtLineEnding;
}

const AT_QUICK_COMMANDS = [
  'AT',
  'AT+VERSION?',
  'AT+NAME?',
  'AT+ADDR?',
  'AT+UART?',
  'AT+PSWD?',
  'AT+ROLE?',
  'AT+STATE?',
  'AT+RSSI?',
  'AT+INQ',
  'AT+HELP',
  'AT+RESET',
] as const;

function lineEndingValue(mode: AtLineEnding): string {
  if (mode === 'CRLF') return '\r\n';
  if (mode === 'LF') return '\n';
  if (mode === 'CR') return '\r';
  return '';
}

function lineEndingLabel(mode: AtLineEnding): string {
  if (mode === 'CRLF') return '\\r\\n';
  if (mode === 'LF') return '\\n';
  if (mode === 'CR') return '\\r';
  return 'none';
}

function textToHex(input: string): string {
  return Array.from(input)
    .map((ch) => ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

interface EspOutputsState {
  led1: boolean; // GPIO 23
  led2: boolean; // GPIO 22
  led3: boolean; // GPIO 21
  relay1: boolean; // GPIO 19
  relay2: boolean; // GPIO 18
  christmas: boolean; // GPIO 25
  pwmDuty: number; // 0..255
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const DEFAULT_OUTPUTS: EspOutputsState = {
  led1: false,
  led2: false,
  led3: false,
  relay1: false,
  relay2: false,
  christmas: false,
  pwmDuty: 128,
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const BluetoothLaptopPage: React.FC = () => {
  const {
    state,
    selectedBoard,
    setActiveScreen,
    applyBtRemoteInput,
    getBtRemoteTelemetrySnapshot,
  } = useIde();

  const isMs = state.lang === 'ms';
  const runtimePlatform = useMemo(() => getBtRuntimePlatform(), []);
  const isAndroidApk = runtimePlatform === 'ANDROID_CAPACITOR';
  const isWindowsExe = runtimePlatform === 'WINDOWS_ELECTRON';
  const webBleSupported = useMemo(() => isWebBluetoothSupported(), []);

  const [pageTab, setPageTab] = useState<PageTab>('SIMULATOR_LAPTOP');

  // Connection & Host state
  const [transport, setTransport] = useState<PhoneTxTransport>(
    isAndroidApk ? 'RFCOMM' : 'VIRTUAL'
  );
  const [wsUrl, setWsUrl] = useState('ws://127.0.0.1:8765');
  const [wsPort, setWsPort] = useState(8765);
  const [txConnected, setTxConnected] = useState(false);
  const [txBusy, setTxBusy] = useState(false);
  const [txPeerName, setTxPeerName] = useState('');
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [btError, setBtError] = useState<string | null>(null);
  const [hostRunning, setHostRunning] = useState(false);
  const [wifiWsRunning, setWifiWsRunning] = useState(false);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [hostClients, setHostClients] = useState<BtRemoteClientInfo[]>([]);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Android BT discovery
  const [pairedDevices, setPairedDevices] = useState<BtDiscoveredDevice[]>([]);
  const [scanningBt, setScanningBt] = useState(false);
  const [selectedDeviceAddr, setSelectedDeviceAddr] = useState('');

  // Windows COM BT ports
  const [comPorts, setComPorts] = useState<BtComPortInfo[]>([]);
  const [selectedComPort, setSelectedComPort] = useState('');

  // Phone Bluetooth Transmitter (TX) live sensor / raw packet state
  const [txStreaming, setTxStreaming] = useState(false);
  const [txRateHz, setTxRateHz] = useState<number>(2);
  const [txAppendNewline, setTxAppendNewline] = useState(true);
  const [rawTxInput, setRawTxInput] = useState('');
  const [txSensor, setTxSensor] = useState<BtRemoteSensorPayload>({
    accelX: 0,
    accelY: 0,
    accelZ: 9.81,
    gyroX: 0,
    gyroY: 0,
    gyroZ: 0,
    micRmsPct: 0,
  });
  const [lastRxSensor, setLastRxSensor] = useState<BtRemoteSensorPayload | null>(null);
  const txSensorRef = useRef<BtRemoteSensorPayload>(txSensor);

  // Signal metrics & pulse
  const [txCount, setTxCount] = useState(0);
  const [rxCount, setRxCount] = useState(0);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [txPulseTs, setTxPulseTs] = useState(0);
  const [rxPulseTs, setRxPulseTs] = useState(0);
  const [pulseActive, setPulseActive] = useState<'TX' | 'RX' | null>(null);

  // ESP32 Zer0-Voice outputs + live IDE telemetry
  const [outputs, setOutputs] = useState<EspOutputsState>(DEFAULT_OUTPUTS);
  const [telemetry, setTelemetry] = useState<BtRemoteTelemetrySnapshot | null>(null);

  // Laptop cursor preview state
  const [cursorPos, setCursorPos] = useState({ x: 50, y: 50 });
  const [lastPointerAction, setLastPointerAction] = useState<string>(
    isMs ? 'Sedia' : 'Ready'
  );
  const [driveOsMouse, setDriveOsMouse] = useState(false);
  const driveOsMouseRef = useRef(false);
  const trackpadRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Voice control (Web Speech API)
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const speechRef = useRef<BrowserSpeechRecognition | null>(null);

  // Console state
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([
    {
      id: 'init_1',
      ts: Date.now(),
      dir: 'SYS',
      text: isMs
        ? 'Simulator Laptop ↔ Telefon TX sedia. Klik Sambung (Virtual / BLE / Wi-Fi WS / RFCOMM) untuk mula.'
        : 'Laptop ↔ Phone TX simulator ready. Click Connect (Virtual / BLE / Wi-Fi WS / RFCOMM) to start.',
    },
  ]);
  const [manualCmd, setManualCmd] = useState('');
  const consoleEndRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<BluetoothRemoteClientController | null>(null);
  const outputsRef = useRef<EspOutputsState>(outputs);
  const pulseTimerRef = useRef<number | null>(null);

  // Interactive AT Command / Bluetooth Serial Terminal state
  const [atDeviceName, setAtDeviceName] = useState('Zer0-Voice');
  const [atPin, setAtPin] = useState('1234');
  const [atBaud, setAtBaud] = useState(115200);
  const [atRole, setAtRole] = useState<0 | 1>(0);
  const [atLineEnding, setAtLineEnding] = useState<AtLineEnding>('CRLF');
  const [atLocalEcho, setAtLocalEcho] = useState(true);
  const [atShowTimestamp, setAtShowTimestamp] = useState(true);
  const [atHexMode, setAtHexMode] = useState(false);
  const [atInput, setAtInput] = useState('');
  const [atHistory, setAtHistory] = useState<string[]>(['AT', 'AT+VERSION?', 'AT+NAME?']);
  const [atHistoryIdx, setAtHistoryIdx] = useState<number>(-1);
  const [atTxBytes, setAtTxBytes] = useState(0);
  const [atRxBytes, setAtRxBytes] = useState(0);
  const [atCopied, setAtCopied] = useState(false);
  const [atLogs, setAtLogs] = useState<AtLogEntry[]>([
    {
      id: 'at_init_1',
      ts: Date.now(),
      dir: 'SYS',
      text: isMs
        ? 'Terminal AT Siri Bluetooth sedia. Taip AT, AT+VERSION?, AT+NAME?, AT+HELP atau klik butang pantas.'
        : 'Bluetooth Serial AT Terminal ready. Type AT, AT+VERSION?, AT+NAME?, AT+HELP or click a quick button.',
    },
  ]);
  const atSectionRef = useRef<HTMLDivElement | null>(null);
  const atInputRef = useRef<HTMLInputElement | null>(null);
  const atEndRef = useRef<HTMLDivElement | null>(null);
  const atConfigRef = useRef({
    name: atDeviceName,
    pin: atPin,
    baud: atBaud,
    role: atRole,
    txConnected,
    txPeerName,
  });

  useEffect(() => {
    atConfigRef.current = {
      name: atDeviceName,
      pin: atPin,
      baud: atBaud,
      role: atRole,
      txConnected,
      txPeerName,
    };
  }, [atDeviceName, atPin, atBaud, atRole, txConnected, txPeerName]);

  useEffect(() => {
    outputsRef.current = outputs;
  }, [outputs]);

  useEffect(() => {
    driveOsMouseRef.current = driveOsMouse;
  }, [driveOsMouse]);

  useEffect(() => {
    txSensorRef.current = txSensor;
  }, [txSensor]);

  const appendLog = useCallback((dir: 'TX' | 'RX' | 'SYS', text: string) => {
    setConsoleLogs((prev) => [
      ...prev.slice(-79),
      {
        id: `${dir}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now(),
        dir,
        text,
      },
    ]);
  }, []);

  const appendAtLog = useCallback(
    (dir: 'TX' | 'RX' | 'SYS', text: string, ending?: AtLineEnding) => {
      setAtLogs((prev) => [
        ...prev.slice(-149),
        {
          id: `at_${dir}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ts: Date.now(),
          dir,
          text,
          ending,
        },
      ]);
      if (dir === 'TX') {
        setAtTxBytes((n) => n + text.length + (ending ? lineEndingValue(ending).length : 0));
      } else if (dir === 'RX') {
        setAtRxBytes((n) => n + text.length + 2);
      }
    },
    []
  );

  const triggerPulse = useCallback((dir: 'TX' | 'RX') => {
    if (dir === 'TX') {
      setTxPulseTs(Date.now());
      setTxCount((c) => c + 1);
    } else {
      setRxPulseTs(Date.now());
      setRxCount((c) => c + 1);
    }
    setPulseActive(dir);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setPulseActive(null);
      pulseTimerRef.current = null;
    }, 520);
  }, []);

  const syncOutputsToVm = useCallback(
    (next: EspOutputsState, peerLabel?: string) => {
      applyBtRemoteInput(peerLabel || txPeerName || 'Zer0-Voice-Phone', {
        switches: {
          led1: next.led1,
          led2: next.led2,
          led3: next.led3,
          relay1: next.relay1,
          relay2: next.relay2,
          christmas: next.christmas,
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
          '25': next.christmas ? 1 : 0,
        },
        analogPins: {
          '25': next.pwmDuty,
        },
      });
    },
    [applyBtRemoteInput, txPeerName]
  );

  const parseEspCommand = useCallback(
    (raw: string): { next: EspOutputsState; reply: string; matched: boolean } => {
      const cmd = raw.trim().toUpperCase();
      const cur = outputsRef.current;
      const next = { ...cur };
      let reply = `OK: ${raw.trim()}`;
      let matched = true;

      if (cmd === 'LED1:ON' || cmd === 'LAMPU1:ON') {
        next.led1 = true;
        reply = 'ESP32 > LED1 (GPIO 23) = ON';
      } else if (cmd === 'LED1:OFF' || cmd === 'LAMPU1:OFF') {
        next.led1 = false;
        reply = 'ESP32 > LED1 (GPIO 23) = OFF';
      } else if (cmd === 'LED2:ON' || cmd === 'LAMPU2:ON') {
        next.led2 = true;
        reply = 'ESP32 > LED2 (GPIO 22) = ON';
      } else if (cmd === 'LED2:OFF' || cmd === 'LAMPU2:OFF') {
        next.led2 = false;
        reply = 'ESP32 > LED2 (GPIO 22) = OFF';
      } else if (cmd === 'LED3:ON' || cmd === 'LAMPU3:ON') {
        next.led3 = true;
        reply = 'ESP32 > LED3 (GPIO 21) = ON';
      } else if (cmd === 'LED3:OFF' || cmd === 'LAMPU3:OFF') {
        next.led3 = false;
        reply = 'ESP32 > LED3 (GPIO 21) = OFF';
      } else if (cmd === 'RELAY1:ON') {
        next.relay1 = true;
        reply = 'ESP32 > RELAY1 (GPIO 19) = ON';
      } else if (cmd === 'RELAY1:OFF') {
        next.relay1 = false;
        reply = 'ESP32 > RELAY1 (GPIO 19) = OFF';
      } else if (cmd === 'RELAY2:ON') {
        next.relay2 = true;
        reply = 'ESP32 > RELAY2 (GPIO 18) = ON';
      } else if (cmd === 'RELAY2:OFF') {
        next.relay2 = false;
        reply = 'ESP32 > RELAY2 (GPIO 18) = OFF';
      } else if (cmd === 'CHRISTMAS:ON' || cmd === 'BUZZER:ON') {
        next.christmas = true;
        reply = 'ESP32 > BUZZER/CHRISTMAS (GPIO 25) = ON';
      } else if (cmd === 'CHRISTMAS:OFF' || cmd === 'BUZZER:OFF') {
        next.christmas = false;
        reply = 'ESP32 > BUZZER/CHRISTMAS (GPIO 25) = OFF';
      } else if (cmd === 'ALL:ON') {
        next.led1 = true;
        next.led2 = true;
        next.led3 = true;
        next.relay1 = true;
        next.relay2 = true;
        next.christmas = true;
        reply = 'ESP32 > SEMUA OUTPUT = ON';
      } else if (cmd === 'ALL:OFF') {
        next.led1 = false;
        next.led2 = false;
        next.led3 = false;
        next.relay1 = false;
        next.relay2 = false;
        next.christmas = false;
        reply = 'ESP32 > SEMUA OUTPUT = OFF';
      } else if (cmd.startsWith('PWM:')) {
        const val = Math.max(0, Math.min(255, Number(cmd.slice(4)) || 0));
        next.pwmDuty = val;
        reply = `ESP32 > PWM (GPIO 25) = ${val}/255`;
      } else if (cmd === 'STATUS') {
        reply = `STATUS L1:${cur.led1 ? 1 : 0} L2:${cur.led2 ? 1 : 0} L3:${
          cur.led3 ? 1 : 0
        } R1:${cur.relay1 ? 1 : 0} R2:${cur.relay2 ? 1 : 0} BZ:${
          cur.christmas ? 1 : 0
        } PWM:${cur.pwmDuty}`;
      } else {
        matched = false;
        reply = `ESP32 > ECHO: ${raw.trim()}`;
      }

      return { next, reply, matched };
    },
    []
  );

  // Lifecycle: create BluetoothRemoteClientController ONLY on SIMULATOR_LAPTOP tab
  useEffect(() => {
    if (pageTab !== 'SIMULATOR_LAPTOP') {
      return;
    }

    const ctrl = new BluetoothRemoteClientController({
      onDeviceFound: (dev) => {
        setPairedDevices((prev) => {
          if (prev.some((d) => d.address === dev.address)) return prev;
          return [...prev, dev];
        });
      },
      onTxConnectionChanged: (info) => {
        setTxConnected(info.connected);
        setTxPeerName(info.connected ? info.name || info.address : '');
        if (info.connected) {
          setBtError(null);
          appendLog(
            'SYS',
            isMs
              ? `Bersambung ke ${info.name || info.address} (${info.transport})`
              : `Connected to ${info.name || info.address} (${info.transport})`
          );
        } else if (info.reason) {
          appendLog(
            'SYS',
            isMs ? `Sambungan terputus: ${info.reason}` : `Disconnected: ${info.reason}`
          );
        }
      },
      onHostStateChanged: (info) => {
        setHostRunning(info.running);
        if (typeof info.wifiWsRunning === 'boolean') setWifiWsRunning(info.wifiWsRunning);
        if (Array.isArray(info.lanUrls)) setLanUrls(info.lanUrls);
        setHostClients(info.clients || []);
        if (info.error) {
          setBtError(info.error);
          appendLog('SYS', `HOST ERROR: ${info.error}`);
        }
      },
      onPacketReceived: (clientId, pkt) => {
        if (pkt.type === 'PAIR_ACK') {
          triggerPulse('RX');
          appendLog('RX', `PAIR_ACK (${clientId})`);
        } else if (pkt.type === 'SENSOR_FRAME') {
          const s = pkt.payload as BtRemoteSensorPayload;
          setLastRxSensor(s);
          applyBtRemoteInput(clientId, { switches: {}, buttons: {}, sliders: {} }, s);
          triggerPulse('RX');
        }
      },
      onRawDataReceived: (_clientId, chunk) => {
        const cleaned = chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const lines = cleaned.split('\n').map((l) => l.trim()).filter(Boolean);
        for (const line of lines) {
          triggerPulse('RX');
          appendAtLog('RX', line);
        }
      },
      onMcsEnvelopeReceived: (clientId, env) => {
        if (env.module === 'SERIAL_TERMINAL') {
          const p = (env.payload ?? {}) as { data?: string };
          const text = String(p.data ?? '').trim();
          if (!text) return;
          const { next, reply, matched } = parseEspCommand(text);
          if (matched) {
            setOutputs(next);
            syncOutputsToVm(next, clientId);
          }
          triggerPulse('RX');
          appendLog('RX', reply);

          // Echo reply frame back to host clients if on virtual/host bus
          const replyEnv = createMcsWpEnvelope({
            sessionId: env.sessionId,
            module: 'SERIAL_TERMINAL',
            type: 'SERIAL_DATA',
            sequenceNumber: ctrl.nextSeq(),
            payload: { format: 'TEXT', data: reply },
            ackRequired: false,
          });
          void ctrl.sendRawFromHost(clientId, encodeMcsWpFrame(replyEnv)).catch(() => undefined);
        } else if (env.module === 'GYRO_MOUSE') {
          const p = (env.payload ?? {}) as {
            dx?: number;
            dy?: number;
            click?: 'LEFT' | 'RIGHT';
            scroll?: number;
          };
          if (typeof p.dx === 'number' || typeof p.dy === 'number') {
            const dx = Number(p.dx ?? 0);
            const dy = Number(p.dy ?? 0);
            setCursorPos((pos) => ({
              x: Math.max(4, Math.min(96, pos.x + dx * 0.4)),
              y: Math.max(6, Math.min(94, pos.y + dy * 0.4)),
            }));
            triggerPulse('RX');
            if (driveOsMouseRef.current) {
              void ctrl.injectHostMouse({ dx, dy });
            }
          } else if (p.click) {
            setLastPointerAction(
              p.click === 'LEFT'
                ? isMs
                  ? 'Klik Kiri'
                  : 'Left Click'
                : isMs
                ? 'Klik Kanan'
                : 'Right Click'
            );
            triggerPulse('RX');
            appendLog('RX', `MOUSE > ${p.click}`);
            if (driveOsMouseRef.current) {
              void ctrl.injectHostMouse({ click: p.click });
            }
          } else if (typeof p.scroll === 'number') {
            setLastPointerAction(p.scroll < 0 ? 'Scroll Up' : 'Scroll Down');
            triggerPulse('RX');
            if (driveOsMouseRef.current) {
              void ctrl.injectHostMouse({ scroll: p.scroll });
            }
          }
        }
      },
    });

    ctrl.onRttUpdate = (ms) => {
      setRttMs(ms);
    };

    ctrlRef.current = ctrl;
    void ctrl.init().then(() => {
      if (isAndroidApk) {
        void ctrl.listPairedDevices().then((list) => {
          setPairedDevices(list);
          if (list[0]) setSelectedDeviceAddr(list[0].address);
        });
      }
      if (isWindowsExe) {
        void ctrl.listBluetoothComPorts().then((ports) => {
          setComPorts(ports);
          if (ports[0]) setSelectedComPort(ports[0].portPath);
        });
      }
    });

    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      ctrlRef.current = null;
      void ctrl.destroy();
    };
  }, [
    pageTab,
    isAndroidApk,
    isWindowsExe,
    isMs,
    applyBtRemoteInput,
    appendLog,
    parseEspCommand,
    syncOutputsToVm,
    triggerPulse,
    appendAtLog,
  ]);

  useEffect(() => {
    ctrlRef.current?.setAutoReconnect(autoReconnect);
  }, [autoReconnect]);

  // Phone Bluetooth Transmitter (TX) live sensor stream (DeviceMotion + sliders)
  useEffect(() => {
    if (!txStreaming) return;

    const onMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity;
      const rot = ev.rotationRate;
      if (acc || rot) {
        setTxSensor((prev) => ({
          ...prev,
          accelX: Number((acc?.x ?? prev.accelX).toFixed(2)),
          accelY: Number((acc?.y ?? prev.accelY).toFixed(2)),
          accelZ: Number((acc?.z ?? prev.accelZ).toFixed(2)),
          gyroX: Number((rot?.beta ?? prev.gyroX).toFixed(2)),
          gyroY: Number((rot?.gamma ?? prev.gyroY).toFixed(2)),
          gyroZ: Number((rot?.alpha ?? prev.gyroZ).toFixed(2)),
        }));
      }
    };
    window.addEventListener('devicemotion', onMotion);

    const intervalMs = Math.max(100, Math.round(1000 / Math.max(1, txRateHz)));
    const timerId = window.setInterval(() => {
      const ctrl = ctrlRef.current;
      const payload = txSensorRef.current;
      if (ctrl && txConnected) {
        triggerPulse('TX');
        void ctrl.sendFromTx(
          createBtPacket('SENSOR_FRAME', ctrl.getDeviceId(), ctrl.nextSeq(), payload, 'FULL_LAB')
        );
      } else {
        setLastRxSensor(payload);
        applyBtRemoteInput('phone_tx_preview', { switches: {}, buttons: {}, sliders: {} }, payload);
      }
    }, intervalMs);

    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.clearInterval(timerId);
    };
  }, [txStreaming, txRateHz, txConnected, applyBtRemoteInput, triggerPulse]);

  // Poll live telemetry from IDE VM
  useEffect(() => {
    const refresh = () => {
      try {
        setTelemetry(getBtRemoteTelemetrySnapshot());
      } catch {
        // ignore
      }
    };
    refresh();
    const id = window.setInterval(refresh, 1000);
    return () => window.clearInterval(id);
  }, [getBtRemoteTelemetrySnapshot]);

  // Keep console scrolled to bottom
  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [consoleLogs]);

  // Keep AT terminal scrolled to bottom
  useEffect(() => {
    atEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [atLogs]);

  const sendEspCommand = useCallback(
    async (command: string) => {
      const trimmed = command.trim();
      if (!trimmed) return;

      triggerPulse('TX');
      appendLog('TX', trimmed);

      // Update local simulator + IDE VM immediately for zero-lag tactile feedback
      const { next, reply, matched } = parseEspCommand(trimmed);
      if (matched) {
        setOutputs(next);
        syncOutputsToVm(next);
      }

      const ctrl = ctrlRef.current;
      if (ctrl && txConnected) {
        try {
          await ctrl.sendMcsWp(
            'SERIAL_TERMINAL',
            'SERIAL_DATA',
            { format: 'TEXT', data: trimmed },
            { ackRequired: false }
          );
          if (transport === 'RFCOMM' || transport === 'BLE') {
            appendLog('RX', reply);
            triggerPulse('RX');
          }
        } catch (err) {
          appendLog(
            'SYS',
            isMs
              ? `Gagal hantar: ${err instanceof Error ? err.message : String(err)}`
              : `Send failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      } else {
        // Local loopback preview even before explicitly connecting
        window.setTimeout(() => {
          triggerPulse('RX');
          appendLog('RX', `${reply} ${isMs ? '(pratonton)' : '(preview)'}`);
        }, 90);
      }
    },
    [appendLog, isMs, parseEspCommand, syncOutputsToVm, transport, triggerPulse, txConnected]
  );

  const handleToggleConnect = async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    setBtError(null);
    if (txConnected) {
      await ctrl.disconnectTx();
      return;
    }
    setTxBusy(true);
    try {
      const target =
        transport === 'WIFI_WS'
          ? wsUrl.trim() || `ws://127.0.0.1:${wsPort}`
          : transport === 'VIRTUAL'
          ? 'Zer0-Voice (Virtual ESP32)'
          : transport === 'BLE' && !isAndroidApk
          ? 'ESP32-BLE'
          : selectedDeviceAddr.trim();

      if (transport === 'RFCOMM' && isAndroidApk && !target) {
        const msg = isMs
          ? 'Sila pilih peranti Bluetooth ESP32 dahulu (klik Imbas) atau guna mod Virtual.'
          : 'Please pick a paired Bluetooth ESP32 device (tap Scan) or use Virtual mode.';
        setBtError(msg);
        appendLog('SYS', msg);
        return;
      }

      if (transport === 'BLE' && isAndroidApk && !target) {
        const msg = isMs
          ? 'Sila pilih peranti BLE dahulu (klik Imbas) atau guna mod Virtual.'
          : 'Please pick a BLE device first (tap Scan) or use Virtual mode.';
        setBtError(msg);
        appendLog('SYS', msg);
        return;
      }

      await ctrl.connectTx(target, transport, 'FULL_LAB');
      if (transport === 'VIRTUAL') setHostRunning(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBtError(msg);
      appendLog('SYS', isMs ? `Gagal sambung: ${msg}` : `Connection failed: ${msg}`);
    } finally {
      setTxBusy(false);
    }
  };

  const handleSendRawPacket = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = rawTxInput;
    if (!raw.trim()) return;
    const payload = txAppendNewline ? `${raw}\n` : raw;
    const ctrl = ctrlRef.current;
    if (ctrl && txConnected && transport === 'BLE' && !isAndroidApk) {
      triggerPulse('TX');
      appendLog('TX', `[RAW] ${raw.trim()}`);
      await ctrl.sendRawFromTx(payload).catch((err) => {
        setBtError(err instanceof Error ? err.message : String(err));
      });
    } else {
      await sendEspCommand(raw.trim());
    }
    setRawTxInput('');
  };

  const handleScanBt = async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    setBtError(null);
    if (!isAndroidApk && webBleSupported) {
      // Trigger real Web Bluetooth device picker directly on Chrome/Edge
      setTransport('BLE');
      setTxBusy(true);
      try {
        await ctrl.connectTx('ESP32-BLE', 'BLE', 'FULL_LAB');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setBtError(msg);
        appendLog('SYS', msg);
      } finally {
        setTxBusy(false);
      }
      return;
    }
    const granted = await ctrl.requestAndroidPermissions();
    if (!granted) {
      const msg = isMs ? 'Kebenaran Bluetooth ditolak.' : 'Bluetooth permission denied.';
      setBtError(msg);
      appendLog('SYS', msg);
      return;
    }
    setScanningBt(true);
    try {
      const paired = await ctrl.listPairedDevices();
      setPairedDevices(paired);
      if (paired[0] && !selectedDeviceAddr) setSelectedDeviceAddr(paired[0].address);
      await ctrl.startScan(true);
      window.setTimeout(() => {
        void ctrl.stopScan();
        setScanningBt(false);
      }, 6000);
    } catch {
      setScanningBt(false);
    }
  };

  const handleToggleBtHost = async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    if (hostRunning) {
      await ctrl.stopHost();
      appendLog('SYS', isMs ? 'BT Host dihentikan.' : 'BT Host stopped.');
    } else {
      const res = await ctrl.startHost();
      if (res.ok) {
        appendLog(
          'SYS',
          isMs
            ? 'BT Host aktif — sedia menerima telefon.'
            : 'BT Host active — ready for phone.'
        );
      } else {
        appendLog('SYS', res.error || (isMs ? 'Gagal mula BT Host.' : 'Failed to start BT Host.'));
      }
    }
  };

  const handleToggleWifiWsHost = async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    if (wifiWsRunning) {
      await ctrl.stopWifiWsHost();
      appendLog('SYS', isMs ? 'Wi-Fi WS Host dihentikan.' : 'Wi-Fi WS Host stopped.');
    } else {
      const res = await ctrl.startWifiWsHost(wsPort);
      if (res.ok) {
        setWifiWsRunning(true);
        setLanUrls(res.lanUrls || []);
        appendLog(
          'SYS',
          `Wi-Fi WS Host ON @ ${(res.lanUrls && res.lanUrls[0]) || `ws://127.0.0.1:${wsPort}`}`
        );
      } else {
        appendLog('SYS', res.error || 'Wi-Fi WS Host error');
      }
    }
  };

  const handleRefreshComPorts = async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    const ports = await ctrl.listBluetoothComPorts();
    setComPorts(ports);
    if (ports[0] && !selectedComPort) setSelectedComPort(ports[0].portPath);
    appendLog(
      'SYS',
      isMs
        ? `Ditemui ${ports.length} port COM Bluetooth.`
        : `Found ${ports.length} Bluetooth COM port(s).`
    );
  };

  const handleConnectCom = async () => {
    const ctrl = ctrlRef.current;
    if (!ctrl || !selectedComPort) return;
    const res = await ctrl.connectBluetoothComPort(selectedComPort);
    if (res.ok) {
      appendLog('SYS', `COM BT bersambung: ${selectedComPort}`);
    } else {
      appendLog('SYS', res.error || `Gagal sambung ${selectedComPort}`);
    }
  };

  const handleCopyUrl = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedUrl(url);
    window.setTimeout(() => setCopiedUrl(null), 1600);
  };

  // Trackpad handlers (Phone -> Laptop cursor)
  const sendMouseMove = (dx: number, dy: number) => {
    setCursorPos((pos) => ({
      x: Math.max(4, Math.min(96, pos.x + dx * 0.4)),
      y: Math.max(6, Math.min(94, pos.y + dy * 0.4)),
    }));
    const ctrl = ctrlRef.current;
    if (ctrl && txConnected) {
      triggerPulse('TX');
      void ctrl.sendMcsWp('GYRO_MOUSE', 'MOUSE_DELTA', { dx, dy }, { ackRequired: false });
    }
    if (driveOsMouse && ctrl) {
      void ctrl.injectHostMouse({ dx, dy });
    }
  };

  const sendMouseClick = (click: 'LEFT' | 'RIGHT') => {
    setLastPointerAction(
      click === 'LEFT'
        ? isMs
          ? 'Klik Kiri'
          : 'Left Click'
        : isMs
        ? 'Klik Kanan'
        : 'Right Click'
    );
    triggerPulse('TX');
    appendLog('TX', `MOUSE > ${click}`);
    const ctrl = ctrlRef.current;
    if (ctrl && txConnected) {
      void ctrl.sendMcsWp('GYRO_MOUSE', 'MOUSE_CLICK', { click }, { ackRequired: false });
    }
    if (driveOsMouse && ctrl) {
      void ctrl.injectHostMouse({ click });
    }
  };

  const sendMouseScroll = (delta: number) => {
    setLastPointerAction(delta < 0 ? 'Scroll Up' : 'Scroll Down');
    triggerPulse('TX');
    const ctrl = ctrlRef.current;
    if (ctrl && txConnected) {
      void ctrl.sendMcsWp('GYRO_MOUSE', 'MOUSE_SCROLL', { scroll: delta }, { ackRequired: false });
    }
    if (driveOsMouse && ctrl) {
      void ctrl.injectHostMouse({ scroll: delta });
    }
  };

  const handleTrackpadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    trackpadRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
  };

  const handleTrackpadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!trackpadRef.current.active) return;
    const dx = Math.round((e.clientX - trackpadRef.current.lastX) * 1.4);
    const dy = Math.round((e.clientY - trackpadRef.current.lastY) * 1.4);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    trackpadRef.current.lastX = e.clientX;
    trackpadRef.current.lastY = e.clientY;
    sendMouseMove(dx, dy);
  };

  const handleTrackpadPointerUp = () => {
    trackpadRef.current.active = false;
  };

  // Voice control (Web Speech API)
  const interpretVoiceTranscript = (raw: string) => {
    const t = raw.toLowerCase();
    const isOff = /\b(off|padam|tutup|mati|hentik|stop|close)\b/.test(t);
    const isOn = /\b(on|buka|hidup|nyala|mula|start|open)\b/.test(t);

    if (/\b(semua|all)\b/.test(t)) {
      if (isOff) return 'ALL:OFF';
      if (isOn) return 'ALL:ON';
    }
    if (/\b(status|keadaan)\b/.test(t)) return 'STATUS';
    if (/\b(christmas|krismas|lagu|buzzer|bunyi|melodi)\b/.test(t)) {
      return isOff ? 'CHRISTMAS:OFF' : 'CHRISTMAS:ON';
    }
    if (/\b(relay\s*1|geganti\s*1|kipas)\b/.test(t)) {
      return isOff ? 'RELAY1:OFF' : 'RELAY1:ON';
    }
    if (/\b(relay\s*2|geganti\s*2|pam)\b/.test(t)) {
      return isOff ? 'RELAY2:OFF' : 'RELAY2:ON';
    }
    if (/\b(led\s*1|lampu\s*1|satu)\b/.test(t)) {
      return isOff ? 'LED1:OFF' : 'LED1:ON';
    }
    if (/\b(led\s*2|lampu\s*2|dua)\b/.test(t)) {
      return isOff ? 'LED2:OFF' : 'LED2:ON';
    }
    if (/\b(led\s*3|lampu\s*3|tiga)\b/.test(t)) {
      return isOff ? 'LED3:OFF' : 'LED3:ON';
    }
    return null;
  };

  const handleToggleVoice = () => {
    if (listening) {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceNote(
        isMs
          ? 'Pelayar ini tidak menyokong pengecaman suara. Gunakan butang di atas.'
          : 'Speech recognition is not supported on this browser. Use the buttons above.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = isMs ? 'ms-MY' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        const mapped = interpretVoiceTranscript(transcript);
        if (mapped) {
          setVoiceNote(`"${transcript}" → ${mapped}`);
          void sendEspCommand(mapped);
        } else {
          setVoiceNote(
            isMs
              ? `Tidak dikenali: "${transcript}". Cuba "lampu 1 buka" atau "semua padam".`
              : `Unrecognized: "${transcript}". Try "led 1 on" or "all off".`
          );
        }
      };
      rec.onerror = (ev) => {
        setVoiceNote(
          isMs
            ? `Ralat mikrofon: ${ev.error || 'tidak tersedia'}`
            : `Mic error: ${ev.error || 'unavailable'}`
        );
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      speechRef.current = rec;
      setListening(true);
      setVoiceNote(
        isMs
          ? 'Mendengar... sebut contohnya "lampu 1 buka" atau "relay 1 off".'
          : 'Listening... say e.g. "led 1 on" or "relay 1 off".'
      );
      rec.start();
    } catch {
      setListening(false);
      setVoiceNote(
        isMs ? 'Gagal memulakan mikrofon.' : 'Could not start microphone.'
      );
    }
  };

  const handleManualSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCmd.trim()) return;
    void sendEspCommand(manualCmd);
    setManualCmd('');
  };

  const evaluateLocalAtCommand = useCallback(
    (raw: string): string[] => {
      const cmdTrim = raw.trim();
      const upper = cmdTrim.toUpperCase();
      const cfg = atConfigRef.current;

      if (upper === 'AT') {
        return ['OK'];
      }
      if (upper === 'AT+VERSION?' || upper === 'AT+VER?' || upper === 'AT+GMR') {
        return [`+VERSION:ESP32-BT-SPP-v4.2.1 (${cfg.name})`, 'OK'];
      }
      if (upper === 'AT+NAME?') {
        return [`+NAME:${cfg.name}`, 'OK'];
      }
      if (upper.startsWith('AT+NAME=')) {
        const nextName = cmdTrim.slice(8).trim();
        if (!nextName) return ['ERROR:(1)'];
        setAtDeviceName(nextName);
        return [`+NAME:${nextName}`, 'OK'];
      }
      if (upper === 'AT+PSWD?' || upper === 'AT+PIN?') {
        return [`+PSWD:${cfg.pin}`, 'OK'];
      }
      if (upper.startsWith('AT+PSWD=') || upper.startsWith('AT+PIN=')) {
        const eqIdx = cmdTrim.indexOf('=');
        const nextPin = cmdTrim.slice(eqIdx + 1).replace(/"/g, '').trim();
        if (!/^\d{4,6}$/.test(nextPin)) return ['ERROR:(2)'];
        setAtPin(nextPin);
        return [`+PSWD:${nextPin}`, 'OK'];
      }
      if (upper === 'AT+UART?' || upper === 'AT+BAUD?') {
        return [`+UART:${cfg.baud},0,0`, 'OK'];
      }
      if (upper.startsWith('AT+UART=') || upper.startsWith('AT+BAUD=')) {
        const eqIdx = cmdTrim.indexOf('=');
        const parsedBaud = Number(cmdTrim.slice(eqIdx + 1).split(',')[0].trim());
        const allowed = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
        if (!allowed.includes(parsedBaud)) return ['ERROR:(3)'];
        setAtBaud(parsedBaud);
        return [`+UART:${parsedBaud},0,0`, 'OK'];
      }
      if (upper === 'AT+ROLE?') {
        return [`+ROLE:${cfg.role} (${cfg.role === 0 ? 'Slave' : 'Master'})`, 'OK'];
      }
      if (upper === 'AT+ROLE=0' || upper === 'AT+ROLE=1') {
        const nextRole = upper.endsWith('1') ? 1 : 0;
        setAtRole(nextRole);
        return [`+ROLE:${nextRole} (${nextRole === 0 ? 'Slave' : 'Master'})`, 'OK'];
      }
      if (upper === 'AT+ADDR?') {
        return ['+ADDR:24:6F:28:AB:CD:EF', 'OK'];
      }
      if (upper === 'AT+STATE?') {
        const st = cfg.txConnected
          ? `CONNECTED (${cfg.txPeerName || 'Zer0-Voice'})`
          : 'PAIRED';
        return [`+STATE:${st}`, 'OK'];
      }
      if (upper === 'AT+RSSI?') {
        const jitter = -52 - Math.floor(Math.random() * 12);
        return [`+RSSI:${jitter} dBm`, 'OK'];
      }
      if (upper === 'AT+INQ') {
        return [
          `+INQ:24:6F:28:AB:CD:EF,1F00,7FFF (${cfg.name})`,
          '+INQ:98:D3:31:FB:22:10,1F00,7B20 (HC-05)',
          '+INQ:7C:9E:BD:45:1A:08,0000,7C11 (ESP32-BLE-Lab)',
          'OK',
        ];
      }
      if (upper === 'AT+DISC') {
        if (ctrlRef.current && cfg.txConnected) {
          void ctrlRef.current.disconnectTx();
        }
        return ['+DISC:OK', 'OK'];
      }
      if (upper === 'AT+RESET' || upper === 'AT+ORGL') {
        setAtDeviceName('Zer0-Voice');
        setAtPin('1234');
        setAtBaud(115200);
        setAtRole(0);
        return [upper === 'AT+ORGL' ? '+ORGL:FACTORY_DEFAULT' : '+RESET:REBOOTING', 'OK'];
      }
      if (upper === 'AT+HELP') {
        return [
          'AT | AT+VERSION? | AT+NAME? | AT+NAME=<n> | AT+PSWD? | AT+PSWD=<pin>',
          'AT+UART? | AT+UART=<baud>,0,0 | AT+ROLE? | AT+ROLE=0|1 | AT+ADDR?',
          'AT+STATE? | AT+RSSI? | AT+INQ | AT+DISC | AT+RESET | AT+ORGL',
          'LED1:ON | LED1:OFF | RELAY1:ON | STATUS | ALL:OFF',
          'OK',
        ];
      }

      // Allow direct ESP32 control commands inside the AT serial terminal
      const espRes = parseEspCommand(cmdTrim);
      if (espRes.matched) {
        setOutputs(espRes.next);
        syncOutputsToVm(espRes.next);
        return [espRes.reply, 'OK'];
      }

      return ['ERROR:(0)'];
    },
    [parseEspCommand, syncOutputsToVm]
  );

  const sendAtCommand = useCallback(
    async (rawCmd: string) => {
      const trimmed = rawCmd.trim();
      if (!trimmed) return;

      setAtHistory((prev) => {
        const deduped = prev.filter((item) => item !== trimmed);
        return [...deduped.slice(-29), trimmed];
      });
      setAtHistoryIdx(-1);

      if (atLocalEcho) {
        appendAtLog('TX', trimmed, atLineEnding);
      }
      triggerPulse('TX');

      const framed = `${trimmed}${lineEndingValue(atLineEnding)}`;
      const ctrl = ctrlRef.current;

      // Real hardware transport: transmit framed AT bytes directly
      if (ctrl && txConnected && transport !== 'VIRTUAL') {
        try {
          await ctrl.sendRawFromTx(framed);
          appendAtLog(
            'SYS',
            isMs
              ? `Dihantar melalui ${transport} (${framed.length} bait)`
              : `Sent over ${transport} (${framed.length} bytes)`
          );
          return;
        } catch (err) {
          appendAtLog(
            'SYS',
            isMs
              ? `Gagal hantar AT: ${err instanceof Error ? err.message : String(err)}`
              : `AT send failed: ${err instanceof Error ? err.message : String(err)}`
          );
          return;
        }
      }

      // Virtual Bluetooth AT module simulator response
      const lines = evaluateLocalAtCommand(trimmed);
      window.setTimeout(() => {
        triggerPulse('RX');
        for (const line of lines) {
          appendAtLog('RX', line);
        }
      }, 75);
    },
    [
      appendAtLog,
      atLineEnding,
      atLocalEcho,
      evaluateLocalAtCommand,
      isMs,
      transport,
      triggerPulse,
      txConnected,
    ]
  );

  const handleAtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!atInput.trim()) return;
    void sendAtCommand(atInput);
    setAtInput('');
  };

  const handleAtKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      if (atHistory.length === 0) return;
      e.preventDefault();
      const nextIdx = atHistoryIdx === -1 ? atHistory.length - 1 : Math.max(0, atHistoryIdx - 1);
      setAtHistoryIdx(nextIdx);
      setAtInput(atHistory[nextIdx] || '');
    } else if (e.key === 'ArrowDown') {
      if (atHistoryIdx === -1) return;
      e.preventDefault();
      const nextIdx = atHistoryIdx + 1;
      if (nextIdx >= atHistory.length) {
        setAtHistoryIdx(-1);
        setAtInput('');
      } else {
        setAtHistoryIdx(nextIdx);
        setAtInput(atHistory[nextIdx] || '');
      }
    }
  };

  const handleCopyAtLogs = () => {
    const text = atLogs
      .map((l) => `${atShowTimestamp ? `[${formatTime(l.ts)}] ` : ''}${l.dir}: ${l.text}`)
      .join('\n');
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setAtCopied(true);
    window.setTimeout(() => setAtCopied(false), 1400);
  };

  const outputCards = [
    {
      key: 'led1',
      label: 'LED1',
      pin: 'GPIO 23',
      on: outputs.led1,
      cmdOn: 'LED1:ON',
      cmdOff: 'LED1:OFF',
      icon: Lightbulb,
      activeClass: 'bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300',
    },
    {
      key: 'led2',
      label: 'LED2',
      pin: 'GPIO 22',
      on: outputs.led2,
      cmdOn: 'LED2:ON',
      cmdOff: 'LED2:OFF',
      icon: Lightbulb,
      activeClass: 'bg-teal-500/15 border-teal-500/50 text-teal-600 dark:text-teal-300',
    },
    {
      key: 'led3',
      label: 'LED3',
      pin: 'GPIO 21',
      on: outputs.led3,
      cmdOn: 'LED3:ON',
      cmdOff: 'LED3:OFF',
      icon: Lightbulb,
      activeClass: 'bg-sky-500/15 border-sky-500/50 text-sky-600 dark:text-sky-300',
    },
    {
      key: 'relay1',
      label: 'RELAY1',
      pin: 'GPIO 19',
      on: outputs.relay1,
      cmdOn: 'RELAY1:ON',
      cmdOff: 'RELAY1:OFF',
      icon: Power,
      activeClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-300',
    },
    {
      key: 'relay2',
      label: 'RELAY2',
      pin: 'GPIO 18',
      on: outputs.relay2,
      cmdOn: 'RELAY2:ON',
      cmdOff: 'RELAY2:OFF',
      icon: Power,
      activeClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-300',
    },
    {
      key: 'christmas',
      label: 'BUZZER',
      pin: `GPIO 25 · ${outputs.pwmDuty}`,
      on: outputs.christmas,
      cmdOn: 'CHRISTMAS:ON',
      cmdOff: 'CHRISTMAS:OFF',
      icon: Bell,
      activeClass: 'bg-rose-500/15 border-rose-500/50 text-rose-600 dark:text-rose-300',
    },
  ];

  const activeOutputCount = outputCards.filter((c) => c.on).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--ide-app-bg)] text-[var(--ide-fg)]">
      {/* Top Bar */}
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
              <Laptop className="w-4 h-4 text-[var(--ide-accent)] shrink-0" />
              <span className="truncate">
                {isMs
                  ? 'Simulator Laptop & Bluetooth ESP32'
                  : 'Laptop & Bluetooth ESP32 Simulator'}
              </span>
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden md:block">
              {isMs
                ? 'Kawal papan ESP32 (Zer0-Voice) & penunjuk laptop dari telefon secara masa nyata'
                : 'Control ESP32 (Zer0-Voice) & laptop pointer from your phone in real time'}
            </p>
          </div>
        </div>

        {/* Segmented Page Tabs */}
        <div
          role="tablist"
          aria-label="Bluetooth page views"
          className="flex items-center p-1 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={pageTab === 'SIMULATOR_LAPTOP'}
            onClick={() => setPageTab('SIMULATOR_LAPTOP')}
            className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              pageTab === 'SIMULATOR_LAPTOP'
                ? 'bg-[var(--ide-accent)] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{isMs ? 'Simulator Laptop' : 'Laptop Simulator'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pageTab === 'WIRELESS_LAB'}
            onClick={() => setPageTab('WIRELESS_LAB')}
            className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              pageTab === 'WIRELESS_LAB'
                ? 'bg-[var(--ide-accent)] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
            }`}
          >
            <Bluetooth className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isMs ? 'Wireless Lab (6 Modul)' : 'Wireless Lab (6 Modules)'}
            </span>
            <span className="sm:hidden">Lab</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('TELEGRAM_BOT')}
            className="h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer text-sky-600 dark:text-sky-300 hover:bg-sky-500/15"
            title={isMs ? 'Buka Simulator Bot Telegram ESP32' : 'Open ESP32 Telegram Bot Page'}
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isMs ? 'Bot Telegram' : 'Telegram Bot'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      {pageTab === 'WIRELESS_LAB' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <BluetoothRemoteModal embedded />
        </div>
      ) : (
        <main className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 lg:p-5">
          <div className="max-w-[1440px] mx-auto grid grid-cols-1 xl:grid-cols-[minmax(300px,340px)_112px_1fr] gap-4 items-stretch">
            {/* ZONE 1: TELEFON ANDROID (Bluetooth Transmitter) */}
            <section
              aria-label={isMs ? 'Telefon Android Pemancar Bluetooth' : 'Android Phone Bluetooth Transmitter'}
              className="flex flex-col rounded-[28px] border-2 border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900/95 shadow-lg overflow-hidden"
            >
              {/* Phone speaker notch */}
              <div className="pt-2.5 pb-1.5 flex items-center justify-center gap-2 border-b border-[var(--ide-border-subtle)] bg-slate-200/60 dark:bg-slate-950/60">
                <div className="w-12 h-1.5 rounded-full bg-slate-400/60 dark:bg-slate-700" />
              </div>

              <div className="p-3.5 flex flex-col gap-3 flex-1">
                {/* Phone header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Smartphone className="w-4 h-4 text-[var(--ide-accent)] shrink-0" />
                    <div className="min-w-0">
                      <h2 className="text-xs font-bold leading-tight truncate">
                        {isMs ? 'Telefon Android (TX)' : 'Android Phone (TX)'}
                      </h2>
                      <p className="text-[10px] font-mono-code text-slate-500 dark:text-slate-400 truncate">
                        Zer0-Voice · {transport}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${
                      txConnected
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                        : 'bg-slate-200/80 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {txConnected ? (
                      <BluetoothConnected className="w-3.5 h-3.5" />
                    ) : (
                      <Bluetooth className="w-3.5 h-3.5" />
                    )}
                    <span>{txConnected ? (isMs ? 'Sambung' : 'Linked') : isMs ? 'Terputus' : 'Idle'}</span>
                  </div>
                </div>

                {/* Transport selector */}
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]">
                  {(['VIRTUAL', 'WIFI_WS', 'RFCOMM', 'BLE'] as PhoneTxTransport[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTransport(t)}
                      className={`h-7 rounded-lg text-[10px] font-mono-code font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        transport === t
                          ? 'bg-[var(--ide-accent)] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t === 'WIFI_WS' ? 'WS' : t}
                    </button>
                  ))}
                </div>

                {/* Transport-specific inputs */}
                {transport === 'WIFI_WS' && (
                  <input
                    type="text"
                    value={wsUrl}
                    onChange={(e) => setWsUrl(e.target.value)}
                    placeholder="ws://192.168.1.10:8765"
                    aria-label="Wi-Fi WebSocket URL"
                    className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code focus:outline-none focus:border-[var(--ide-accent)]"
                  />
                )}

                {(transport === 'RFCOMM' || transport === 'BLE') && (
                  <div className="space-y-1.5">
                    {isAndroidApk ? (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedDeviceAddr}
                          onChange={(e) => setSelectedDeviceAddr(e.target.value)}
                          aria-label={isMs ? 'Peranti Bluetooth' : 'Bluetooth Device'}
                          className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code"
                        >
                          <option value="">
                            {pairedDevices.length
                              ? isMs
                                ? 'Pilih peranti...'
                                : 'Select device...'
                              : isMs
                              ? 'Tiada peranti (klik Imbas)'
                              : 'No devices (tap Scan)'}
                          </option>
                          {pairedDevices.map((d) => (
                            <option key={d.address} value={d.address}>
                              {d.name} ({d.address})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleScanBt}
                          disabled={scanningBt}
                          title={isMs ? 'Imbas Bluetooth' : 'Scan Bluetooth'}
                          className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <BluetoothSearching className="w-3.5 h-3.5" />
                          <span>{scanningBt ? '...' : isMs ? 'Imbas' : 'Scan'}</span>
                        </button>
                      </div>
                    ) : transport === 'BLE' && webBleSupported ? (
                      <div className="text-[10.5px] leading-snug text-teal-700 dark:text-teal-300 bg-teal-500/10 border border-teal-500/30 rounded-lg px-2.5 py-1.5">
                        {isMs
                          ? 'Web Bluetooth sedia! Tekan Sambung untuk pilih ESP32 BLE (Nordic UART / HM-10).'
                          : 'Web Bluetooth ready! Click Connect to pair an ESP32 BLE device (Nordic UART / HM-10).'}
                      </div>
                    ) : (
                      <div className="text-[10.5px] leading-snug text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                        {transport === 'RFCOMM'
                          ? isMs
                            ? 'RFCOMM Bluetooth Classic tersedia pada APK Android. Pada web, pilih VIRTUAL, WS atau BLE (Chrome/Edge).'
                            : 'RFCOMM Classic BT runs on Android APK. On web, use VIRTUAL, WS, or BLE (Chrome/Edge).'
                          : isMs
                          ? 'Web Bluetooth tidak disokong pada pelayar ini. Gunakan Chrome/Edge (HTTPS) atau VIRTUAL.'
                          : 'Web Bluetooth unavailable on this browser. Use Chrome/Edge (HTTPS) or VIRTUAL.'}
                      </div>
                    )}
                  </div>
                )}

                {btError && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] text-rose-700 dark:text-rose-300 leading-snug">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="min-w-0">{btError}</span>
                  </div>
                )}

                {/* Connect / Disconnect + Auto Reconnect */}
                <button
                  type="button"
                  onClick={handleToggleConnect}
                  disabled={txBusy}
                  className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    txConnected
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-[var(--ide-accent)] hover:opacity-90 text-white'
                  } disabled:opacity-60`}
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  <span>
                    {txBusy
                      ? isMs
                        ? 'Menyambung...'
                        : 'Connecting...'
                      : txConnected
                      ? isMs
                        ? 'Putuskan Sambungan'
                        : 'Disconnect'
                      : transport === 'BLE' && !isAndroidApk && webBleSupported
                      ? isMs
                        ? 'Imbas & Sambung BLE'
                        : 'Scan & Connect BLE'
                      : isMs
                      ? 'Sambung ke Laptop / ESP32'
                      : 'Connect to Laptop / ESP32'}
                  </span>
                </button>
                <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoReconnect}
                      onChange={(e) => setAutoReconnect(e.target.checked)}
                      className="accent-[var(--ide-accent)]"
                    />
                    <span>{isMs ? 'Auto-sambung semula' : 'Auto-reconnect'}</span>
                  </label>
                  {transport !== 'VIRTUAL' && !txConnected && (
                    <button
                      type="button"
                      onClick={() => setTransport('VIRTUAL')}
                      className="font-semibold text-[var(--ide-accent)] hover:underline cursor-pointer"
                    >
                      {isMs ? 'Guna Virtual' : 'Use Virtual'}
                    </button>
                  )}
                </div>

                {/* ESP32 Quick Switches */}
                <div className="space-y-1.5 pt-1 border-t border-[var(--ide-border-subtle)]">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>{isMs ? 'Kawalan ESP32 (Zer0-Voice)' : 'ESP32 Controls (Zer0-Voice)'}</span>
                    <span className="font-mono-code tabular-nums text-[10px] text-slate-500">
                      {activeOutputCount}/6 ON
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {outputCards.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => void sendEspCommand(item.on ? item.cmdOff : item.cmdOn)}
                          className={`h-10 px-2.5 rounded-xl border text-left flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                            item.on
                              ? item.activeClass
                              : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200 hover:border-[var(--ide-accent)]/50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold leading-none truncate">
                                {item.label}
                              </div>
                              <div className="text-[9px] font-mono-code opacity-75 leading-tight mt-0.5 truncate">
                                {item.pin.split('·')[0].trim()}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono-code font-bold shrink-0">
                            {item.on ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void sendEspCommand('ALL:ON')}
                      className="h-7 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold whitespace-nowrap cursor-pointer"
                    >
                      {isMs ? 'Semua ON' : 'All ON'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendEspCommand('ALL:OFF')}
                      className="h-7 rounded-lg bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[10px] font-bold whitespace-nowrap cursor-pointer"
                    >
                      {isMs ? 'Semua OFF' : 'All OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendEspCommand('STATUS')}
                      className="h-7 rounded-lg bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 border border-[var(--ide-border-subtle)] text-[10px] font-bold font-mono-code whitespace-nowrap cursor-pointer"
                    >
                      STATUS
                    </button>
                  </div>
                </div>

                {/* PWM Slider */}
                <div className="space-y-1 pt-1 border-t border-[var(--ide-border-subtle)]">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold flex items-center gap-1 text-slate-600 dark:text-slate-300">
                      <Sliders className="w-3 h-3" />
                      {isMs ? 'PWM Buzzer (GPIO 25)' : 'PWM Buzzer (GPIO 25)'}
                    </span>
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
                    onPointerUp={(e) => {
                      const val = Number((e.target as HTMLInputElement).value);
                      void sendEspCommand(`PWM:${val}`);
                    }}
                    aria-label="PWM Duty Cycle"
                    className="w-full accent-[var(--ide-accent)] cursor-pointer"
                  />
                </div>

                {/* Voice Control */}
                <div className="space-y-1.5 pt-1 border-t border-[var(--ide-border-subtle)]">
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    className={`w-full h-8 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      listening
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-[var(--ide-accent)]/60'
                    }`}
                  >
                    {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>
                      {listening
                        ? isMs
                          ? 'Berhenti Dengar...'
                          : 'Stop Listening...'
                        : isMs
                        ? 'Arahan Suara (Zer0-Voice)'
                        : 'Voice Command (Zer0-Voice)'}
                    </span>
                  </button>
                  {voiceNote && (
                    <p className="text-[10px] leading-snug text-slate-600 dark:text-slate-400 px-1">
                      {voiceNote}
                    </p>
                  )}
                </div>

                {/* Phone Bluetooth Transmitter (TX) — Sensor Stream & Raw SerialBT Packet */}
                <div className="space-y-2 pt-1.5 border-t border-[var(--ide-border-subtle)]">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-1">
                      <Radio className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
                      <span>{isMs ? 'Pemancar Bluetooth (TX)' : 'Bluetooth Transmitter (TX)'}</span>
                    </span>
                    <select
                      value={txRateHz}
                      onChange={(e) => setTxRateHz(Number(e.target.value) || 2)}
                      aria-label="TX Rate Hz"
                      className="h-5 px-1 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[9.5px] font-mono-code"
                    >
                      <option value={1}>1 Hz</option>
                      <option value={2}>2 Hz</option>
                      <option value={5}>5 Hz</option>
                      <option value={10}>10 Hz</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !txStreaming;
                      setTxStreaming(next);
                      appendLog(
                        'SYS',
                        next
                          ? isMs
                            ? `Pemancar Sensor TX AKTIF (${txRateHz} Hz) → ESP32/Laptop.`
                            : `Sensor TX Stream ON (${txRateHz} Hz) → ESP32/Laptop.`
                          : isMs
                          ? 'Pemancar Sensor TX dihentikan.'
                          : 'Sensor TX Stream stopped.'
                      );
                    }}
                    className={`w-full h-8 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      txStreaming
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-[var(--ide-accent)]/60'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>
                      {txStreaming
                        ? isMs
                          ? `Sedang Memancar (${txRateHz} Hz)`
                          : `Transmitting (${txRateHz} Hz)`
                        : isMs
                        ? 'Mula Pancar Sensor (Gyro/Accel)'
                        : 'Start Sensor TX (Gyro/Accel)'}
                    </span>
                  </button>

                  {/* Interactive Tilt Sliders for testing without hardware gyroscope */}
                  <div className="grid grid-cols-2 gap-1.5 text-[9.5px] font-mono-code">
                    <label className="space-y-0.5">
                      <div className="flex justify-between">
                        <span>AX</span>
                        <span className="tabular-nums">{txSensor.accelX.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={-10}
                        max={10}
                        step={0.5}
                        value={txSensor.accelX}
                        onChange={(e) =>
                          setTxSensor((s) => ({ ...s, accelX: Number(e.target.value) }))
                        }
                        className="w-full accent-[var(--ide-accent)] cursor-pointer"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <div className="flex justify-between">
                        <span>AY</span>
                        <span className="tabular-nums">{txSensor.accelY.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={-10}
                        max={10}
                        step={0.5}
                        value={txSensor.accelY}
                        onChange={(e) =>
                          setTxSensor((s) => ({ ...s, accelY: Number(e.target.value) }))
                        }
                        className="w-full accent-[var(--ide-accent)] cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Raw SerialBT Packet Transmitter */}
                  <form onSubmit={handleSendRawPacket} className="flex items-center gap-1">
                    <input
                      type="text"
                      value={rawTxInput}
                      onChange={(e) => setRawTxInput(e.target.value)}
                      placeholder={isMs ? 'Hantar paket TX mentah...' : 'Send raw TX packet...'}
                      className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10.5px] font-mono-code focus:outline-none focus:border-[var(--ide-accent)]"
                    />
                    <label
                      title={isMs ? 'Tambah aksara baris baharu (\\n)' : 'Append newline (\\n)'}
                      className="h-7 px-1.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[9.5px] font-mono-code flex items-center gap-0.5 shrink-0 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={txAppendNewline}
                        onChange={(e) => setTxAppendNewline(e.target.checked)}
                        className="accent-[var(--ide-accent)]"
                      />
                      \n
                    </label>
                    <button
                      type="submit"
                      aria-label={isMs ? 'Pancar Paket' : 'Transmit Packet'}
                      className="h-7 px-2 rounded-lg bg-[var(--ide-accent)] text-white text-[10px] font-bold shrink-0 cursor-pointer"
                    >
                      TX
                    </button>
                  </form>
                </div>

                {/* Touch Trackpad */}
                <div className="space-y-1.5 pt-1 border-t border-[var(--ide-border-subtle)] mt-auto">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-1">
                      <MousePointer2 className="w-3 h-3" />
                      {isMs ? 'Pad Sentuh Laptop' : 'Laptop Trackpad'}
                    </span>
                    <span className="text-[9px] font-mono-code text-slate-500">
                      {isMs ? 'Seret' : 'Drag'}
                    </span>
                  </div>
                  <div
                    onPointerDown={handleTrackpadPointerDown}
                    onPointerMove={handleTrackpadPointerMove}
                    onPointerUp={handleTrackpadPointerUp}
                    onPointerCancel={handleTrackpadPointerUp}
                    className="h-20 rounded-xl border border-dashed border-slate-400/70 dark:border-slate-600 bg-[var(--ide-panel-surface)] flex items-center justify-center text-[11px] text-slate-500 select-none touch-none cursor-crosshair"
                  >
                    {isMs ? 'Seret untuk gerakkan kursor laptop' : 'Drag to move laptop cursor'}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendMouseClick('LEFT')}
                      className="col-span-1 h-7 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[10px] font-semibold cursor-pointer"
                    >
                      {isMs ? 'Kiri' : 'Left'}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMouseClick('RIGHT')}
                      className="col-span-1 h-7 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[10px] font-semibold cursor-pointer"
                    >
                      {isMs ? 'Kanan' : 'Right'}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMouseScroll(-120)}
                      aria-label="Scroll Up"
                      className="h-7 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMouseScroll(120)}
                      aria-label="Scroll Down"
                      className="h-7 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* ZONE 2: ALIRAN ISYARAT BLUETOOTH (SVG directional bridge) */}
            <div className="flex xl:flex-col items-center justify-center gap-3 py-2 xl:py-6 px-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono-code font-bold text-slate-500 dark:text-slate-400">
                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
                <span>{transport}</span>
              </div>

              {/* Desktop horizontal signal SVG */}
              <svg
                viewBox="0 0 100 60"
                className="hidden xl:block w-full max-w-[104px] h-16 overflow-visible"
                aria-hidden="true"
              >
                <path
                  d="M 4 22 L 96 22"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                  className={
                    pulseActive === 'TX'
                      ? 'text-[var(--ide-accent)]'
                      : 'text-slate-300 dark:text-slate-700'
                  }
                />
                <polygon
                  points="96,22 88,18 88,26"
                  className={
                    pulseActive === 'TX'
                      ? 'fill-[var(--ide-accent)]'
                      : 'fill-slate-400 dark:fill-slate-600'
                  }
                />
                {pulseActive === 'TX' && (
                  <circle key={txPulseTs} cx="10" cy="22" r="4.5" className="fill-[var(--ide-accent)] motion-reduce:hidden">
                    <animate
                      attributeName="cx"
                      from="6"
                      to="92"
                      dur="0.45s"
                      fill="freeze"
                    />
                  </circle>
                )}

                <path
                  d="M 96 42 L 4 42"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                  className={
                    pulseActive === 'RX'
                      ? 'text-emerald-500'
                      : 'text-slate-300 dark:text-slate-700'
                  }
                />
                <polygon
                  points="4,42 12,38 12,46"
                  className={
                    pulseActive === 'RX'
                      ? 'fill-emerald-500'
                      : 'fill-slate-400 dark:fill-slate-600'
                  }
                />
                {pulseActive === 'RX' && (
                  <circle key={rxPulseTs} cx="90" cy="42" r="4.5" className="fill-emerald-500 motion-reduce:hidden">
                    <animate
                      attributeName="cx"
                      from="94"
                      to="8"
                      dur="0.45s"
                      fill="freeze"
                    />
                  </circle>
                )}
              </svg>

              {/* Quiet tabular telemetry counters */}
              <div className="grid grid-cols-3 xl:grid-cols-1 gap-2 w-full max-w-[320px] xl:max-w-[96px] text-center font-mono-code tabular-nums">
                <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-2 py-1.5">
                  <div className="text-[9px] text-slate-500">TX</div>
                  <div className="text-xs font-bold">{txCount}</div>
                </div>
                <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-2 py-1.5">
                  <div className="text-[9px] text-slate-500">RX</div>
                  <div className="text-xs font-bold">{rxCount}</div>
                </div>
                <div className="rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] px-2 py-1.5">
                  <div className="text-[9px] text-slate-500">RTT</div>
                  <div className="text-xs font-bold">{rttMs !== null ? `${rttMs}ms` : '—'}</div>
                </div>
              </div>
            </div>

            {/* ZONE 3: SIMULATOR LAPTOP (Windows Host Receiver & ESP32 Monitor) */}
            <section
              aria-label={isMs ? 'Simulator Laptop Windows Host' : 'Windows Host Laptop Simulator'}
              className="flex flex-col min-w-0"
            >
              {/* Laptop screen bezel */}
              <div className="flex-1 flex flex-col rounded-t-2xl border-2 border-slate-300 dark:border-slate-700 bg-[var(--ide-panel-surface)] shadow-xl overflow-hidden">
                {/* Webcam bezel dot */}
                <div className="h-5 bg-slate-200 dark:bg-slate-950 border-b border-[var(--ide-border-subtle)] flex items-center justify-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-700" />
                  <span className="text-[9px] font-mono-code text-slate-500 dark:text-slate-400">
                    {isMs ? 'MicroControlSim Host · Windows Laptop' : 'MicroControlSim Host · Windows Laptop'}
                  </span>
                </div>

                {/* Host Action Bar */}
                <div className="p-2.5 sm:px-3.5 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleBtHost}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        hostRunning
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-[var(--ide-accent)]/60'
                      }`}
                    >
                      <Bluetooth className="w-3.5 h-3.5" />
                      <span>
                        {hostRunning
                          ? isMs
                            ? 'BT Host: ON'
                            : 'BT Host: ON'
                          : isMs
                          ? 'Mula BT Host'
                          : 'Start BT Host'}
                      </span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleToggleWifiWsHost}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                          wifiWsRunning
                            ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300'
                            : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] hover:border-[var(--ide-accent)]/60'
                        }`}
                      >
                        <Wifi className="w-3.5 h-3.5" />
                        <span>{wifiWsRunning ? 'WS Host: ON' : 'Wi-Fi WS Host'}</span>
                      </button>
                      <input
                        type="number"
                        value={wsPort}
                        min={1024}
                        max={65535}
                        onChange={(e) => setWsPort(Number(e.target.value) || 8765)}
                        aria-label="WebSocket Host Port"
                        className="w-16 h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code tabular-nums"
                      />
                    </div>

                    {isWindowsExe && (
                      <div className="flex items-center gap-1">
                        <select
                          value={selectedComPort}
                          onChange={(e) => setSelectedComPort(e.target.value)}
                          aria-label="COM BT Port"
                          className="h-8 px-2 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-mono-code"
                        >
                          <option value="">{comPorts.length ? 'COM BT...' : 'Tiada COM'}</option>
                          {comPorts.map((p) => (
                            <option key={p.portPath} value={p.portPath}>
                              {p.label || p.portPath}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleRefreshComPorts}
                          title={isMs ? 'Muat semula COM BT' : 'Refresh COM BT'}
                          className="h-8 w-8 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleConnectCom}
                          disabled={!selectedComPort}
                          className="h-8 px-2 rounded-lg bg-[var(--ide-accent)] text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {isMs ? 'Buka COM' : 'Open COM'}
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveScreen('IDE')}
                    className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
                    <span>{isMs ? 'Buka Litar di IDE' : 'Open Circuit in IDE'}</span>
                  </button>
                </div>

                {/* Connected Clients & Live Sensor RX Strip */}
                {(hostClients.length > 0 || lastRxSensor) && (
                  <div className="px-3.5 py-1.5 border-b border-[var(--ide-border-subtle)] bg-emerald-500/8 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-code">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        {hostClients.length > 0
                          ? `${hostClients.length} ${isMs ? 'peranti bersambung' : 'connected'}`
                          : isMs
                          ? 'Pratonton Sensor'
                          : 'Sensor Preview'}
                      </span>
                      {hostClients.slice(0, 2).map((c) => (
                        <span
                          key={c.clientId}
                          className="px-1.5 py-0.5 rounded bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300"
                        >
                          {c.name} [{c.transport}] RX:{c.rxPackets} TX:{c.txPackets}
                        </span>
                      ))}
                    </div>
                    {lastRxSensor && (
                      <span className="tabular-nums text-slate-600 dark:text-slate-300">
                        AX:{lastRxSensor.accelX.toFixed(1)} AY:{lastRxSensor.accelY.toFixed(1)} AZ:
                        {lastRxSensor.accelZ.toFixed(1)}
                      </span>
                    )}
                  </div>
                )}

                {/* LAN URLs strip when Wi-Fi WS Host running */}
                {wifiWsRunning && lanUrls.length > 0 && (
                  <div className="px-3.5 py-1.5 border-b border-[var(--ide-border-subtle)] bg-sky-500/10 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-sky-700 dark:text-sky-300">
                      {isMs ? 'URL Telefon (Wi-Fi WS):' : 'Phone URL (Wi-Fi WS):'}
                    </span>
                    {lanUrls.map((url) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => handleCopyUrl(url)}
                        className="px-2 py-0.5 rounded-md border border-sky-500/35 bg-[var(--ide-panel-surface)] font-mono-code flex items-center gap-1 cursor-pointer hover:bg-sky-500/15"
                      >
                        <span>{url}</span>
                        {copiedUrl === url ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3 opacity-70" />
                        )}
                      </button>
                    ))}
                    {hostClients.length > 0 && (
                      <span className="ml-auto font-mono-code text-slate-500">
                        {hostClients.length} {isMs ? 'klien' : 'client(s)'}
                      </span>
                    )}
                  </div>
                )}

                {/* Laptop Screen Interior: 2-column grid */}
                <div className="flex-1 min-h-0 p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4">
                  {/* Left: Cursor Viewport + ESP32 Output Monitor */}
                  <div className="flex flex-col gap-3.5 min-w-0">
                    {/* Laptop Cursor Viewport */}
                    <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] overflow-hidden">
                      <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold flex items-center gap-1.5">
                          <MousePointer2 className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
                          {isMs ? 'Skrin Kursor Laptop' : 'Laptop Cursor Viewport'}
                        </span>
                        <div className="flex items-center gap-2 font-mono-code tabular-nums text-[10px] text-slate-500">
                          <span>
                            X:{Math.round(cursorPos.x)}% Y:{Math.round(cursorPos.y)}%
                          </span>
                          <span>· {lastPointerAction}</span>
                        </div>
                      </div>
                      <div className="relative h-36 bg-slate-100 dark:bg-slate-950/70 overflow-hidden">
                        {/* subtle dot grid */}
                        <div
                          className="absolute inset-0 opacity-30 pointer-events-none"
                          style={{
                            backgroundImage:
                              'radial-gradient(circle, currentColor 1px, transparent 1px)',
                            backgroundSize: '20px 20px',
                          }}
                        />
                        <div
                          className="absolute transition-transform duration-75 ease-out pointer-events-none"
                          style={{
                            left: `${cursorPos.x}%`,
                            top: `${cursorPos.y}%`,
                            transform: 'translate(-2px, -2px)',
                          }}
                        >
                          <MousePointer2 className="w-5 h-5 text-[var(--ide-accent)] drop-shadow-md fill-white dark:fill-slate-900" />
                        </div>
                        {isWindowsExe && (
                          <label className="absolute bottom-2 left-2 px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)]/95 text-[10px] font-semibold flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={driveOsMouse}
                              onChange={(e) => setDriveOsMouse(e.target.checked)}
                              className="accent-[var(--ide-accent)]"
                            />
                            <span>
                              {isMs ? 'Kawal tetikus Windows sebenar' : 'Drive real Windows cursor'}
                            </span>
                          </label>
                        )}
                      </div>
                    </div>

                    {/* ESP32 Output Monitor */}
                    <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-app-bg)] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-bold flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-[var(--ide-accent)]" />
                          <span>
                            {isMs ? 'Monitor Output ESP32' : 'ESP32 Output Monitor'}
                          </span>
                        </h3>
                        <div className="flex items-center gap-2 text-[10px] font-mono-code tabular-nums text-slate-500">
                          <span>{telemetry?.boardId || selectedBoard?.id || 'esp32_devkit_v1'}</span>
                          <span className="flex items-center gap-0.5">
                            <Zap className="w-3 h-3 text-amber-500" />
                            {(telemetry?.totalCurrentMa ?? 0).toFixed(1)} mA
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {outputCards.map((item) => {
                          const Icon = item.icon;
                          return (
                            <div
                              key={item.key}
                              className={`p-2.5 rounded-xl border transition-colors ${
                                item.on
                                  ? item.activeClass
                                  : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <Icon className="w-4 h-4 shrink-0" />
                                <span className="text-[10px] font-mono-code font-bold px-1.5 py-0.5 rounded border border-current/25">
                                  {item.on ? 'ON' : 'OFF'}
                                </span>
                              </div>
                              <div className="mt-2 text-xs font-bold leading-none">
                                {item.label}
                              </div>
                              <div className="mt-0.5 text-[10px] font-mono-code tabular-nums opacity-80">
                                {item.pin}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Right: SerialBT Bidirectional Console */}
                  <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-slate-950 text-slate-100 flex flex-col min-h-[300px] overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold font-mono-code flex items-center gap-1.5 text-teal-300">
                        <Terminal className="w-3.5 h-3.5" />
                        SerialBT Console
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            atSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            window.setTimeout(() => atInputRef.current?.focus(), 200);
                          }}
                          className="h-6 px-2 rounded-md border border-teal-500/40 bg-teal-500/15 hover:bg-teal-500/25 text-[10px] font-mono-code font-bold text-teal-200 cursor-pointer whitespace-nowrap"
                        >
                          AT Terminal
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsoleLogs([])}
                          title={isMs ? 'Padam log' : 'Clear log'}
                          className="h-6 px-2 rounded-md border border-slate-700 hover:bg-slate-800 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isMs ? 'Padam' : 'Clear'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1 font-mono-code text-[11px] leading-relaxed">
                      {consoleLogs.length === 0 ? (
                        <div className="text-slate-500 text-center py-8">
                          {isMs ? 'Tiada mesej SerialBT lagi.' : 'No SerialBT messages yet.'}
                        </div>
                      ) : (
                        consoleLogs.map((entry) => (
                          <div key={entry.id} className="flex items-start gap-2 break-words">
                            <span className="text-slate-500 tabular-nums shrink-0 text-[10px] pt-px">
                              {formatTime(entry.ts)}
                            </span>
                            <span
                              className={`font-bold shrink-0 text-[10px] pt-px ${
                                entry.dir === 'TX'
                                  ? 'text-sky-400'
                                  : entry.dir === 'RX'
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              {entry.dir}
                            </span>
                            <span className="text-slate-200 min-w-0">{entry.text}</span>
                          </div>
                        ))
                      )}
                      <div ref={consoleEndRef} />
                    </div>
                    <form
                      onSubmit={handleManualSend}
                      className="p-2 border-t border-slate-800 flex items-center gap-1.5 bg-slate-900"
                    >
                      <input
                        type="text"
                        value={manualCmd}
                        onChange={(e) => setManualCmd(e.target.value)}
                        placeholder="LED1:ON, RELAY1:OFF, STATUS..."
                        aria-label="SerialBT command"
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono-code text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                      />
                      <button
                        type="submit"
                        className="h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isMs ? 'Hantar' : 'Send'}</span>
                      </button>
                    </form>
                  </div>
                </div>

                {/* Interactive Bluetooth Serial / AT Command Terminal Panel */}
                <div
                  ref={atSectionRef}
                  className="mx-3 sm:mx-4 mb-4 rounded-xl border border-slate-700/80 bg-slate-950 text-slate-100 overflow-hidden shadow-lg"
                >
                  {/* Terminal Header */}
                  <div className="px-3 py-2 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs font-bold font-mono-code text-emerald-300">
                        {isMs
                          ? 'Terminal Komunikasi Siri Bluetooth (AT)'
                          : 'Bluetooth Serial AT Terminal'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono-code tabular-nums text-slate-300">
                        {atDeviceName} · {atBaud} bps · {atRole === 0 ? 'Slave' : 'Master'}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code font-bold ${
                          txConnected && transport !== 'VIRTUAL'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                        }`}
                      >
                        {txConnected && transport !== 'VIRTUAL'
                          ? `${transport} LIVE`
                          : isMs
                          ? 'SIMULASI AT'
                          : 'AT SIM'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-code tabular-nums">
                      <span className="text-sky-300">TX:{atTxBytes}B</span>
                      <span className="text-emerald-300">RX:{atRxBytes}B</span>
                      <select
                        value={atLineEnding}
                        onChange={(e) => setAtLineEnding(e.target.value as AtLineEnding)}
                        aria-label={isMs ? 'Akhiran baris AT' : 'AT line ending'}
                        className="h-6 px-1.5 rounded border border-slate-700 bg-slate-950 text-slate-200 text-[10px] font-mono-code cursor-pointer"
                      >
                        <option value="CRLF">CRLF (\r\n)</option>
                        <option value="LF">LF (\n)</option>
                        <option value="CR">CR (\r)</option>
                        <option value="NONE">{isMs ? 'Tiada' : 'None'}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setAtLocalEcho((v) => !v)}
                        className={`h-6 px-1.5 rounded border text-[10px] font-bold cursor-pointer ${
                          atLocalEcho
                            ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                            : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        Echo
                      </button>
                      <button
                        type="button"
                        onClick={() => setAtShowTimestamp((v) => !v)}
                        className={`h-6 px-1.5 rounded border text-[10px] font-bold cursor-pointer ${
                          atShowTimestamp
                            ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        TS
                      </button>
                      <button
                        type="button"
                        onClick={() => setAtHexMode((v) => !v)}
                        className={`h-6 px-1.5 rounded border text-[10px] font-bold cursor-pointer ${
                          atHexMode
                            ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        HEX
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyAtLogs}
                        className="h-6 px-2 rounded border border-slate-700 hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer"
                      >
                        {atCopied ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{atCopied ? (isMs ? 'Disalin' : 'Copied') : isMs ? 'Salin' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAtLogs([]);
                          setAtTxBytes(0);
                          setAtRxBytes(0);
                        }}
                        className="h-6 px-2 rounded border border-slate-700 hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isMs ? 'Padam' : 'Clear'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick AT Command Chips */}
                  <div className="px-3 py-2 border-b border-slate-800/90 bg-slate-900/60 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-slate-400 mr-1">
                      {isMs ? 'Arahan Pantas:' : 'Quick AT:'}
                    </span>
                    {AT_QUICK_COMMANDS.map((cmd) => (
                      <button
                        key={cmd}
                        type="button"
                        onClick={() => void sendAtCommand(cmd)}
                        className="px-2 py-0.5 rounded-md border border-slate-700 bg-slate-950 hover:border-emerald-500/60 hover:text-emerald-300 text-[10.5px] font-mono-code text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {cmd}
                      </button>
                    ))}
                  </div>

                  {/* AT Terminal Output Log */}
                  <div className="h-44 overflow-y-auto p-3 space-y-1 font-mono-code text-[11px] leading-relaxed">
                    {atLogs.length === 0 ? (
                      <div className="text-slate-500 text-center py-10">
                        {isMs
                          ? 'Tiada log AT lagi. Taip AT atau klik butang arahan pantas di atas.'
                          : 'No AT logs yet. Type AT or click a quick command button above.'}
                      </div>
                    ) : (
                      atLogs.map((entry) => {
                        const displayBody = atHexMode
                          ? textToHex(
                              entry.text +
                                (entry.ending ? lineEndingValue(entry.ending) : '')
                            )
                          : entry.text;
                        return (
                          <div key={entry.id} className="flex items-start gap-2 break-all">
                            {atShowTimestamp && (
                              <span className="text-slate-500 tabular-nums shrink-0 text-[10px] pt-px">
                                {formatTime(entry.ts)}
                              </span>
                            )}
                            <span
                              className={`font-bold shrink-0 text-[10px] pt-px ${
                                entry.dir === 'TX'
                                  ? 'text-sky-400'
                                  : entry.dir === 'RX'
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              {entry.dir === 'TX' ? 'TX>' : entry.dir === 'RX' ? 'RX<' : 'SYS'}
                            </span>
                            <span
                              className={`min-w-0 ${
                                entry.dir === 'RX' && entry.text.startsWith('ERROR')
                                  ? 'text-rose-400 font-semibold'
                                  : entry.dir === 'RX' && entry.text === 'OK'
                                  ? 'text-emerald-300 font-bold'
                                  : 'text-slate-200'
                              }`}
                            >
                              {displayBody}
                              {!atHexMode && entry.dir === 'TX' && entry.ending && entry.ending !== 'NONE' && (
                                <span className="ml-1 text-[9.5px] text-slate-500">
                                  {lineEndingLabel(entry.ending)}
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })
                    )}
                    <div ref={atEndRef} />
                  </div>

                  {/* AT Terminal Input Row */}
                  <form
                    onSubmit={handleAtSubmit}
                    className="p-2 border-t border-slate-800 bg-slate-900 flex items-center gap-2"
                  >
                    <span className="pl-1 font-mono-code text-xs font-bold text-emerald-400 shrink-0">
                      AT&gt;
                    </span>
                    <input
                      ref={atInputRef}
                      type="text"
                      value={atInput}
                      onChange={(e) => {
                        setAtInput(e.target.value);
                        setAtHistoryIdx(-1);
                      }}
                      onKeyDown={handleAtKeyDown}
                      placeholder={
                        isMs
                          ? 'Taip arahan AT (cth: AT, AT+NAME=ESP32-Lab, AT+UART=9600,0,0, AT+HELP)...'
                          : 'Type AT command (e.g. AT, AT+NAME=ESP32-Lab, AT+UART=9600,0,0, AT+HELP)...'
                      }
                      aria-label={isMs ? 'Input arahan AT Bluetooth' : 'Bluetooth AT command input'}
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono-code text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Hantar AT' : 'Send AT'}</span>
                    </button>
                  </form>
                </div>
              </div>

              {/* Subtle Laptop Keyboard Hinge Deck */}
              <div className="h-4 mx-[-6px] rounded-b-xl bg-gradient-to-b from-slate-300 to-slate-400 dark:from-slate-700 dark:to-slate-800 border border-slate-400/60 dark:border-slate-700 flex items-center justify-center shadow-md">
                <div className="w-20 h-1 rounded-full bg-slate-500/40 dark:bg-slate-950/60" />
              </div>
            </section>
          </div>
        </main>
      )}
    </div>
  );
};
export default BluetoothLaptopPage;
