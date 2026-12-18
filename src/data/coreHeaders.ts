export interface CoreHeaderVirtualFile {
  header: string;
  category: 'Core' | 'Architecture' | 'Communication' | 'Storage' | 'Hardware';
  architectures: string[];
  descriptionMs: string;
  descriptionEn: string;
  content: string;
}

export const CORE_VIRTUAL_HEADERS: CoreHeaderVirtualFile[] = [
  {
    header: 'Arduino.h',
    category: 'Core',
    architectures: ['*'],
    descriptionMs: 'Header teras rasmi Arduino: pinMode, digitalWrite/Read, analogRead/Write, millis, micros, Serial, String & jenis asas.',
    descriptionEn: 'Official Arduino core header: pinMode, digitalWrite/Read, analogRead/Write, millis, micros, Serial, String & core types.',
    content: `#ifndef Arduino_h
#define Arduino_h

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include "arch.h"

#ifdef __cplusplus
extern "C" {
#endif

#define HIGH 0x1
#define LOW  0x0

#define INPUT 0x0
#define OUTPUT 0x1
#define INPUT_PULLUP 0x2
#define INPUT_PULLDOWN 0x3

#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105

#define LSBFIRST 0
#define MSBFIRST 1
#define CHANGE 1
#define FALLING 2
#define RISING 3

typedef bool boolean;
typedef uint8_t byte;
typedef uint16_t word;

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t val);
int digitalRead(uint8_t pin);
int analogRead(uint8_t pin);
void analogReference(uint8_t mode);
void analogWrite(uint8_t pin, int val);

unsigned long millis(void);
unsigned long micros(void);
void delay(unsigned long ms);
void delayMicroseconds(unsigned int us);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout);
void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder, uint8_t val);
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder);
void attachInterrupt(uint8_t interruptNum, void (*userFunc)(void), int mode);
void detachInterrupt(uint8_t interruptNum);

long map(long x, long in_min, long in_max, long out_min, long out_max);
long random(long max);
long randomSeed(unsigned long seed);
void tone(uint8_t pin, unsigned int frequency, unsigned long duration);
void noTone(uint8_t pin);

void setup(void);
void loop(void);

#ifdef __cplusplus
}
#endif

#endif
`,
  },
  {
    header: 'arch.h',
    category: 'Architecture',
    architectures: ['*'],
    descriptionMs: 'Header pengesanan seni bina silang platform (AVR, ESP32, ESP8266, RP2040, STM32, Renesas RA4M1, Teensy).',
    descriptionEn: 'Cross-architecture board macro & compatibility header (AVR, ESP32, ESP8266, RP2040, STM32, Renesas RA4M1, Teensy).',
    content: `#ifndef ARDUINOSIM_ARCH_H
#define ARDUINOSIM_ARCH_H

#if defined(__AVR__)
  #define ARDUINO_ARCH_NAME "avr"
  #define ARCH_IS_AVR 1
  #define ARCH_HAS_PROGMEM 1
  #define ARCH_ADC_BITS 10
#elif defined(ESP32) || defined(ARDUINO_ARCH_ESP32)
  #define ARDUINO_ARCH_NAME "esp32"
  #define ARCH_IS_ESP32 1
  #define ARCH_HAS_WIFI 1
  #define ARCH_HAS_BLE 1
  #define ARCH_HAS_FREERTOS 1
  #define ARCH_ADC_BITS 12
#elif defined(ESP8266) || defined(ARDUINO_ARCH_ESP8266)
  #define ARDUINO_ARCH_NAME "esp8266"
  #define ARCH_IS_ESP8266 1
  #define ARCH_HAS_WIFI 1
  #define ARCH_ADC_BITS 10
#elif defined(ARDUINO_ARCH_RP2040)
  #define ARDUINO_ARCH_NAME "rp2040"
  #define ARCH_IS_RP2040 1
  #define ARCH_ADC_BITS 12
#elif defined(ARDUINO_ARCH_STM32) || defined(STM32F1)
  #define ARDUINO_ARCH_NAME "stm32"
  #define ARCH_IS_STM32 1
  #define ARCH_ADC_BITS 12
#elif defined(ARDUINO_ARCH_RENESAS_UNO)
  #define ARDUINO_ARCH_NAME "renesas_uno"
  #define ARCH_IS_RENESAS 1
  #define ARCH_ADC_BITS 14
#else
  #define ARDUINO_ARCH_NAME "generic"
  #define ARCH_ADC_BITS 10
#endif

#ifndef PROGMEM
  #define PROGMEM
#endif
#ifndef F
  #define F(s) (s)
#endif
#ifndef IRAM_ATTR
  #define IRAM_ATTR
#endif

#endif
`,
  },
  {
    header: 'Wire.h',
    category: 'Communication',
    architectures: ['*'],
    descriptionMs: 'Header rasmi I2C / TWI TwoWire: begin, beginTransmission, write, endTransmission, requestFrom, available, read.',
    descriptionEn: 'Official I2C / TWI TwoWire header: begin, beginTransmission, write, endTransmission, requestFrom, available, read.',
    content: `#ifndef TwoWire_h
#define TwoWire_h

#include <Arduino.h>

class TwoWire {
  public:
    TwoWire();
    void begin();
    void begin(uint8_t address);
    void begin(int sda, int scl, uint32_t frequency = 100000);
    void setClock(uint32_t clockHz);
    void beginTransmission(uint8_t address);
    uint8_t endTransmission(bool sendStop = true);
    uint8_t requestFrom(uint8_t address, uint8_t quantity, bool sendStop = true);
    size_t write(uint8_t data);
    size_t write(const uint8_t *data, size_t quantity);
    int available(void);
    int read(void);
    int peek(void);
    void flush(void);
};

extern TwoWire Wire;
extern TwoWire Wire1;

#endif
`,
  },
  {
    header: 'SPI.h',
    category: 'Communication',
    architectures: ['*'],
    descriptionMs: 'Header rasmi SPIClass & SPISettings: begin, beginTransaction, transfer, transfer16, endTransaction.',
    descriptionEn: 'Official SPIClass & SPISettings header: begin, beginTransaction, transfer, transfer16, endTransaction.',
    content: `#ifndef _SPI_H_INCLUDED
#define _SPI_H_INCLUDED

#include <Arduino.h>

#define SPI_MODE0 0x00
#define SPI_MODE1 0x04
#define SPI_MODE2 0x08
#define SPI_MODE3 0x0C

class SPISettings {
  public:
    SPISettings(uint32_t clock = 4000000, uint8_t bitOrder = MSBFIRST, uint8_t dataMode = SPI_MODE0);
};

class SPIClass {
  public:
    void begin();
    void begin(int8_t sck, int8_t miso, int8_t mosi, int8_t ss = -1);
    void end();
    void beginTransaction(SPISettings settings);
    uint8_t transfer(uint8_t data);
    uint16_t transfer16(uint16_t data);
    void endTransaction(void);
    void setBitOrder(uint8_t bitOrder);
    void setDataMode(uint8_t dataMode);
    void setClockDivider(uint8_t clockDiv);
};

extern SPIClass SPI;

#endif
`,
  },
  {
    header: 'EEPROM.h',
    category: 'Storage',
    architectures: ['avr', 'esp32', 'esp8266', 'rp2040', 'stm32'],
    descriptionMs: 'Storan EEPROM kekal (read, write, update, get, put, commit, length).',
    descriptionEn: 'Non-volatile EEPROM byte & struct storage (read, write, update, get, put, commit, length).',
    content: `#ifndef EEPROM_h
#define EEPROM_h

#include <Arduino.h>

class EEPROMClass {
  public:
    bool begin(size_t size = 512);
    uint8_t read(int address);
    void write(int address, uint8_t value);
    void update(int address, uint8_t value);
    bool commit(void);
    uint16_t length(void);
};

extern EEPROMClass EEPROM;

#endif
`,
  },
  {
    header: 'Preferences.h',
    category: 'Storage',
    architectures: ['esp32'],
    descriptionMs: 'Storan kunci-nilai NVS ESP32 (begin, putString, getString, putInt, getInt, clear).',
    descriptionEn: 'ESP32 NVS key-value storage (begin, putString, getString, putInt, getInt, clear).',
    content: `#ifndef _PREFERENCES_H_
#define _PREFERENCES_H_

#include <Arduino.h>

class Preferences {
  public:
    bool begin(const char* name, bool readOnly = false);
    void end();
    bool clear();
    size_t putInt(const char* key, int32_t value);
    int32_t getInt(const char* key, int32_t defaultValue = 0);
    size_t putFloat(const char* key, float value);
    float getFloat(const char* key, float defaultValue = 0.0f);
    size_t putString(const char* key, const char* value);
    String getString(const char* key, String defaultValue = String());
};

#endif
`,
  },
  {
    header: 'esp_camera.h',
    category: 'Hardware',
    architectures: ['esp32'],
    descriptionMs: 'Pemacu kamera OV2640/OV5640 ESP32-CAM (memerlukan perkakasan kamera fizikal & PSRAM).',
    descriptionEn: 'ESP32-CAM OV2640/OV5640 DMA camera driver (requires physical camera module & PSRAM).',
    content: `#ifndef _ESP_CAMERA_H_
#define _ESP_CAMERA_H_

#include <stdint.h>
typedef int esp_err_t;
typedef struct { int pin_pwdn; int pin_reset; int pin_xclk; int frame_size; int jpeg_quality; int fb_count; } camera_config_t;
typedef struct { uint8_t *buf; size_t len; size_t width; size_t height; } camera_fb_t;

esp_err_t esp_camera_init(const camera_config_t* config);
camera_fb_t* esp_camera_fb_get(void);
void esp_camera_fb_return(camera_fb_t *fb);

#endif
`,
  },
  {
    header: 'USB.h',
    category: 'Hardware',
    architectures: ['esp32'],
    descriptionMs: 'USB OTG & Native CDC/HID untuk ESP32-S2 dan ESP32-S3 (USB.begin(), USBSerial).',
    descriptionEn: 'Native USB OTG / CDC / HID support for ESP32-S2 and ESP32-S3 (USB.begin(), USBSerial).',
    content: `#ifndef _USB_H_
#define _USB_H_

#include <Arduino.h>

class ESPUSB {
  public:
    bool begin();
    void productName(const char* name);
    void manufacturerName(const char* name);
    void serialNumber(const char* serial);
};

class USBCDC {
  public:
    void begin(unsigned long baud = 115200);
    void end();
    int available();
    int read();
    size_t write(uint8_t c);
    size_t print(const String& s);
    size_t println(const String& s);
};

extern ESPUSB USB;
extern USBCDC USBSerial;

#endif
`,
  },
  {
    header: 'esp_sleep.h',
    category: 'Hardware',
    architectures: ['esp32'],
    descriptionMs: 'Pengurusan Deep Sleep & Light Sleep ESP32 / ESP32-S3 (timer, ext0/ext1, touch wakeup).',
    descriptionEn: 'ESP32 / ESP32-S3 Deep & Light Sleep power management APIs.',
    content: `#ifndef _ESP_SLEEP_H_
#define _ESP_SLEEP_H_

#include <stdint.h>
typedef int esp_err_t;
typedef int esp_sleep_wakeup_cause_t;
#define ESP_SLEEP_WAKEUP_UNDEFINED 0
#define ESP_SLEEP_WAKEUP_EXT0 2
#define ESP_SLEEP_WAKEUP_EXT1 3
#define ESP_SLEEP_WAKEUP_TIMER 4
#define ESP_SLEEP_WAKEUP_TOUCHPAD 5
#define ESP_SLEEP_WAKEUP_GPIO 7

esp_err_t esp_sleep_enable_timer_wakeup(uint64_t time_in_us);
esp_err_t esp_sleep_enable_ext0_wakeup(int gpio_num, int level);
esp_sleep_wakeup_cause_t esp_sleep_get_wakeup_cause(void);
void esp_deep_sleep_start(void);
esp_err_t esp_light_sleep_start(void);

#endif
`,
  },
  {
    header: 'esp32-hal-rgb-led.h',
    category: 'Hardware',
    architectures: ['esp32'],
    descriptionMs: 'Kawalan LED RGB terbina ESP32-S3 / C3 / C6 melalui rgbLedWrite & neopixelWrite.',
    descriptionEn: 'Built-in addressable RGB LED helper for ESP32-S3 / C3 / C6 (rgbLedWrite, neopixelWrite).',
    content: `#ifndef _ESP32_HAL_RGB_LED_H_
#define _ESP32_HAL_RGB_LED_H_

#include <stdint.h>
#ifndef RGB_BUILTIN
#define RGB_BUILTIN 48
#endif
void rgbLedWrite(uint8_t pin, uint8_t red_val, uint8_t green_val, uint8_t blue_val);
void neopixelWrite(uint8_t pin, uint8_t red_val, uint8_t green_val, uint8_t blue_val);

#endif
`,
  },
  {
    header: 'WiFi.h',
    category: 'Communication',
    architectures: ['esp32', 'esp8266', 'renesas_uno', 'rp2040'],
    descriptionMs: 'Stub teras Wi-Fi ESP32 (STA/AP, WL_CONNECTED, localIP, RSSI, SSID, WiFiClient & WiFiServer).',
    descriptionEn: 'Standard ESP32 Wi-Fi core header stub (STA/AP, WL_CONNECTED, localIP, RSSI, SSID, WiFiClient & WiFiServer).',
    content: `#ifndef WiFi_h
#define WiFi_h

#include <Arduino.h>
#include <WiFiClient.h>
#include <WiFiServer.h>

typedef enum {
  WL_NO_SHIELD = 255,
  WL_IDLE_STATUS = 0,
  WL_NO_SSID_AVAIL = 1,
  WL_SCAN_COMPLETED = 2,
  WL_CONNECTED = 3,
  WL_CONNECT_FAILED = 4,
  WL_CONNECTION_LOST = 5,
  WL_DISCONNECTED = 6
} wl_status_t;

typedef enum {
  WIFI_OFF = 0,
  WIFI_STA = 1,
  WIFI_AP = 2,
  WIFI_AP_STA = 3
} WiFiMode_t;

class IPAddress {
  public:
    IPAddress();
    IPAddress(uint8_t first_octet, uint8_t second_octet, uint8_t third_octet, uint8_t fourth_octet);
    String toString() const;
};

class WiFiClass {
  public:
    bool mode(WiFiMode_t m);
    wl_status_t begin(const char* ssid, const char* passphrase = nullptr);
    bool softAP(const char* ssid, const char* passphrase = nullptr, int channel = 1, int ssid_hidden = 0, int max_connection = 4);
    IPAddress softAPIP();
    IPAddress localIP();
    wl_status_t status();
    String SSID() const;
    int32_t RSSI() const;
    String macAddress();
    bool disconnect(bool wifioff = false, bool eraseap = false);
    bool reconnect();
    bool setHostname(const char* hostname);
    int scanNetworks(bool async = false, bool show_hidden = false);
};

extern WiFiClass WiFi;

#endif
`,
  },
  {
    header: 'WiFiClient.h',
    category: 'Communication',
    architectures: ['esp32', 'esp8266', 'renesas_uno', 'rp2040'],
    descriptionMs: 'Stub soket klien TCP WiFiClient (connect, connected, available, readStringUntil, print, println, stop).',
    descriptionEn: 'Standard ESP32 WiFiClient TCP socket stub (connect, connected, available, readStringUntil, print, println, stop).',
    content: `#ifndef WiFiClient_h
#define WiFiClient_h

#include <Arduino.h>

class WiFiClient {
  public:
    WiFiClient();
    int connect(const char* host, uint16_t port);
    uint8_t connected();
    int available();
    int read();
    String readString();
    String readStringUntil(char terminator);
    size_t write(uint8_t b);
    size_t print(const String& s);
    size_t println(const String& s = "");
    void flush();
    void stop();
    operator bool() { return connected() != 0; }
};

#endif
`,
  },
  {
    header: 'WiFiServer.h',
    category: 'Communication',
    architectures: ['esp32', 'esp8266', 'renesas_uno', 'rp2040'],
    descriptionMs: 'Stub pelayan soket TCP mentah WiFiServer (begin, available, accept, hasClient, stop).',
    descriptionEn: 'Standard ESP32 WiFiServer raw TCP socket server stub (begin, available, accept, hasClient, stop).',
    content: `#ifndef WiFiServer_h
#define WiFiServer_h

#include <Arduino.h>
#include <WiFiClient.h>

class WiFiServer {
  public:
    WiFiServer(uint16_t port = 80, uint8_t max_clients = 4);
    void begin(uint16_t port = 0);
    WiFiClient available();
    WiFiClient accept();
    bool hasClient();
    void close();
    void stop();
};

#endif
`,
  },
  {
    header: 'WebServer.h',
    category: 'Communication',
    architectures: ['esp32'],
    descriptionMs: 'Stub pelayan HTTP ESP32 rasmi (WebServer server(80), on, onNotFound, send, handleClient, arg, hasArg, uri).',
    descriptionEn: 'Standard ESP32 WebServer HTTP routing stub (WebServer server(80), on, onNotFound, send, handleClient, arg, hasArg, uri).',
    content: `#ifndef WEBSERVER_H
#define WEBSERVER_H

#include <Arduino.h>
#include <WiFi.h>

enum HTTPMethod {
  HTTP_ANY = 0,
  HTTP_GET = 1,
  HTTP_POST = 2,
  HTTP_PUT = 3,
  HTTP_PATCH = 4,
  HTTP_DELETE = 5,
  HTTP_OPTIONS = 6
};

typedef void (*THandlerFunction)(void);

class WebServer {
  public:
    WebServer(int port = 80);
    void begin();
    void begin(uint16_t port);
    void handleClient();
    void close();
    void stop();

    void on(const String& uri, THandlerFunction handler);
    void on(const String& uri, HTTPMethod method, THandlerFunction fn);
    void onNotFound(THandlerFunction fn);

    void send(int code, const char* content_type = nullptr, const String& content = String(""));
    void sendHeader(const String& name, const String& value, bool first = false);

    String uri();
    HTTPMethod method();
    WiFiClient client();
    String arg(const String& name);
    String arg(int i);
    String argName(int i);
    int args();
    bool hasArg(const String& name);
};

#endif
`,
  },
  {
    header: 'HTTPClient.h',
    category: 'Communication',
    architectures: ['esp32', 'esp8266'],
    descriptionMs: 'Stub klien HTTP REST ESP32 (begin, addHeader, GET, POST, getString, end).',
    descriptionEn: 'Standard ESP32 HTTPClient REST API stub (begin, addHeader, GET, POST, getString, end).',
    content: `#ifndef HTTPClient_H_
#define HTTPClient_H_

#include <Arduino.h>
#include <WiFiClient.h>

class HTTPClient {
  public:
    HTTPClient();
    bool begin(const String& url);
    bool begin(WiFiClient& client, const String& url);
    void addHeader(const String& name, const String& value);
    int GET();
    int POST(const String& payload);
    int PUT(const String& payload);
    String getString();
    int getSize();
    void end();
};

#endif
`,
  },
  {
    header: 'ESPmDNS.h',
    category: 'Communication',
    architectures: ['esp32'],
    descriptionMs: 'Stub penamaan hos setempat mDNS ESP32 (MDNS.begin("esp32"), addService) supaya http://esp32.local boleh disimulasi.',
    descriptionEn: 'Standard ESP32 mDNS local hostname responder stub (MDNS.begin("esp32"), addService) for .local server sketches.',
    content: `#ifndef ESP32MDNS_H
#define ESP32MDNS_H

#include <Arduino.h>

class MDNSResponder {
  public:
    bool begin(const char* hostName);
    void end();
    bool addService(const char* service, const char* proto, uint16_t port);
    bool addServiceTxt(const char* service, const char* proto, const char* key, const char* value);
};

extern MDNSResponder MDNS;

#endif
`,
  },
];

export function findCoreVirtualHeader(headerName: string): CoreHeaderVirtualFile | undefined {
  const clean = headerName.trim().replace(/\\/g, '/').toLowerCase();
  const base = clean.split('/').pop() ?? clean;
  return CORE_VIRTUAL_HEADERS.find(
    (c) => c.header.toLowerCase() === clean || c.header.toLowerCase() === base
  );
}
