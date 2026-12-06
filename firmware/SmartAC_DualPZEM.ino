/**
 * SmartAC_DualPZEM.ino
 * ============================================================================
 * Production Dual PZEM-004T AC Load Controller & Autonomous Safety System
 * For ESP32 (WROOM / NodeMCU-32S)
 *
 * Hardware Wiring:
 * ────────────────────────────────────────────────────────────────────────────
 * • Line 1 PZEM-004T v3.0:
 *     - PZEM TX  -> ESP32 GPIO 16 (RX2)
 *     - PZEM RX  -> ESP32 GPIO 17 (TX2)
 *     - 5V & GND -> 5V & GND
 * • Line 2 PZEM-004T v3.0:
 *     - PZEM TX  -> ESP32 GPIO 18 (RX1)
 *     - PZEM RX  -> ESP32 GPIO 19 (TX1)
 *     - 5V & GND -> 5V & GND
 * • Relays / Solid State Relays (SSR):
 *     - Line 1 Relay Pin: GPIO 25 (Active HIGH)
 *     - Line 2 Relay Pin: GPIO 26 (Active HIGH)
 * ============================================================================
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <PZEM004Tv30.h>
#include <ArduinoJson.h>
#include <math.h>
#include "secrets.h"

// ================= Network & EMQX Credentials =================
// Copy firmware/secrets.example.h -> firmware/secrets.h before compiling.
const char* WIFI_SSID     = SECRET_WIFI_SSID;
const char* WIFI_PASS     = SECRET_WIFI_PASS;

const char* MQTT_BROKER   = SECRET_MQTT_BROKER;
const int   MQTT_PORT     = SECRET_MQTT_PORT; // SSL/TLS secure port
const char* MQTT_USER     = SECRET_MQTT_USER;
const char* MQTT_PASS     = SECRET_MQTT_PASS;
const char* CLIENT_ID     = "ESP32_SmartAC_Controller";
const char* DEVICE_ID     = "esp32_01";

// ================= Pin Configuration =================
#define RELAY_1_PIN   25  // Line 1 Relay
#define RELAY_2_PIN   26  // Line 2 Relay

#define PZEM1_RX_PIN  16  // ESP32 RX2 connected to PZEM 1 TX
#define PZEM1_TX_PIN  17  // ESP32 TX2 connected to PZEM 1 RX

#define PZEM2_RX_PIN  18  // ESP32 RX1 connected to PZEM 2 TX
#define PZEM2_TX_PIN  19  // ESP32 TX1 connected to PZEM 2 RX

// ================= MQTT Topics =================
char TOPIC_LWT[64];
char TOPIC_TELEMETRY[64];
char TOPIC_CMD_LINE1[64];
char TOPIC_CMD_LINE2[64];
char TOPIC_STATE_1[64];
char TOPIC_STATE_2[64];
char TOPIC_CMD_PANIC[64];
char TOPIC_RULES_CMD[64];
char TOPIC_RULES_APPLIED[64];
char TOPIC_EVENT[64];

// ================= Hardware Objects =================
HardwareSerial PzemSerial1(2); // Serial2
HardwareSerial PzemSerial2(1); // Serial1

PZEM004Tv30 pzem1(PzemSerial1, PZEM1_RX_PIN, PZEM1_TX_PIN);
PZEM004Tv30 pzem2(PzemSerial2, PZEM2_RX_PIN, PZEM2_TX_PIN);

WiFiClientSecure netClient;
PubSubClient mqttClient(netClient);

// ================= Protection Rules & State =================
struct Rules {
  float cap = 2000.0;          // Total wattage limit on Grid
  float capInverter = 800.0;   // Total wattage limit on Inverter
  float ov = 250.0;            // Overvoltage trip
  float uv = 180.0;            // Undervoltage trip
  float recover = 240.0;       // Safe voltage recovery threshold
  int   hold = 10;             // Seconds safe condition must hold before recovery
  int   stagger = 3;           // Stagger delay between line power-ons
  int   priority[2] = {1, 2};  // priority[0] is Priority Line, priority[1] is Normal Line
  float lineCaps[2] = {0, 0};  // Individual line wattage overload limit (0 = off)
  float quotas[2]   = {0, 0};  // Individual line daily kWh limit (0 = off)
} rules;

bool relay1State = false;
bool relay2State = false;

unsigned long lastTelemetryMillis = 0;
const unsigned long TELEMETRY_INTERVAL = 1500; // Telemetry streamed every 1.5 seconds

// Voltage monitoring and hysteresis
bool voltageTripped = false;
unsigned long safeVoltageStart = 0;

// Staged load shedding & auto-recovery state
unsigned long normalShedMillis = 0;
const unsigned long SHED_SETTLE_MS = 2500;   // Wait 2.5s for PZEM reading to update after shedding
bool normalAutoShed = false;                 // True only when normal line was turned off by load shedding
unsigned long safeLoadStart = 0;             // Timestamp when load dropped below recovery threshold
const float LOAD_RECOVERY_MARGIN = 100.0;    // Hysteresis buffer (W) below global cap before restoring

void buildTopicStrings() {
  snprintf(TOPIC_LWT, sizeof(TOPIC_LWT), "panel/%s/status", DEVICE_ID);
  snprintf(TOPIC_TELEMETRY, sizeof(TOPIC_TELEMETRY), "panel/%s/telemetry", DEVICE_ID);
  snprintf(TOPIC_CMD_LINE1, sizeof(TOPIC_CMD_LINE1), "panel/%s/line/1/cmd", DEVICE_ID);
  snprintf(TOPIC_CMD_LINE2, sizeof(TOPIC_CMD_LINE2), "panel/%s/line/2/cmd", DEVICE_ID);
  snprintf(TOPIC_STATE_1, sizeof(TOPIC_STATE_1), "panel/%s/line/1/state", DEVICE_ID);
  snprintf(TOPIC_STATE_2, sizeof(TOPIC_STATE_2), "panel/%s/line/2/state", DEVICE_ID);
  snprintf(TOPIC_CMD_PANIC, sizeof(TOPIC_CMD_PANIC), "panel/%s/cmd/panic", DEVICE_ID);
  snprintf(TOPIC_RULES_CMD, sizeof(TOPIC_RULES_CMD), "panel/%s/config/rules", DEVICE_ID);
  snprintf(TOPIC_RULES_APPLIED, sizeof(TOPIC_RULES_APPLIED), "panel/%s/config/applied", DEVICE_ID);
  snprintf(TOPIC_EVENT, sizeof(TOPIC_EVENT), "panel/%s/event", DEVICE_ID);
}

// Publish relay state back to PWA
void publishLineState(int lineId, bool on, const char* reason) {
  StaticJsonDocument<200> doc;
  doc["id"] = lineId;
  doc["state"] = on ? "ON" : "OFF";
  doc["on"] = on;
  doc["reason"] = reason;

  char buf[200];
  serializeJson(doc, buf);
  const char* topic = (lineId == 1) ? TOPIC_STATE_1 : TOPIC_STATE_2;
  mqttClient.publish(topic, buf, true);
  Serial.printf("[STATE] Line %d -> %s (%s)\n", lineId, on ? "ON" : "OFF", reason);
}

// Publish security / safety event log to PWA
void publishEvent(const char* type, int lineId, const char* reason, float value = 0) {
  StaticJsonDocument<256> doc;
  doc["type"] = type;
  doc["line"] = lineId;
  doc["reason"] = reason;
  if (value > 0) doc["val"] = value;
  doc["ts"] = millis();

  char buf[256];
  serializeJson(doc, buf);
  mqttClient.publish(TOPIC_EVENT, buf);
  Serial.printf("[EVENT] Type: %s | Line: %d | Reason: %s\n", type, lineId, reason);
}

// Set relay physical state safely
void setRelay(int lineId, bool state, const char* reason) {
  if (lineId == 1) {
    relay1State = state;
    digitalWrite(RELAY_1_PIN, relay1State ? HIGH : LOW);
    publishLineState(1, relay1State, reason);
  } else if (lineId == 2) {
    relay2State = state;
    digitalWrite(RELAY_2_PIN, relay2State ? HIGH : LOW);
    publishLineState(2, relay2State, reason);
  }

  // Clear auto-shed flag if the normal line is manually switched, panicked, or tripped for another reason
  int normalLine = (rules.priority[0] == 2) ? 1 : 2;
  if (lineId == normalLine && strcmp(reason, "overload") != 0) {
    normalAutoShed = false;
    safeLoadStart = 0;
  }
}

// Master panic kill switch
void panicCutoff() {
  Serial.println("[PANIC] Isolating all relays immediately!");
  normalAutoShed = false;
  safeLoadStart = 0;
  setRelay(1, false, "panic");
  setRelay(2, false, "panic");
  publishEvent("panic", 0, "Emergency master cutoff activated");
}

// ================= Command Handler =================
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  char message[length + 1];
  memcpy(message, payload, length);
  message[length] = '\0';

  Serial.printf("[MQTT] Topic: %s | Msg: %s\n", topic, message);

  // Line 1 Switch Command (supports both esp32_01 and esp01 topics)
  if (strstr(topic, "/line/1/cmd") != NULL) {
    StaticJsonDocument<200> doc;
    if (!deserializeJson(doc, message)) {
      bool target = false;
      if (doc.containsKey("state")) {
        const char* st = doc["state"];
        target = (strcasecmp(st, "ON") == 0);
      } else if (doc.containsKey("on")) {
        target = doc["on"].as<bool>();
      }
      if (target && voltageTripped) {
        Serial.println("[SAFETY] Blocked Line 1 ON command: mains voltage fault active");
        setRelay(1, false, "voltage");
      } else {
        setRelay(1, target, "manual");
      }
    }
  }
  // Line 2 Switch Command (supports both esp32_01 and esp01 topics)
  else if (strstr(topic, "/line/2/cmd") != NULL) {
    StaticJsonDocument<200> doc;
    if (!deserializeJson(doc, message)) {
      bool target = false;
      if (doc.containsKey("state")) {
        const char* st = doc["state"];
        target = (strcasecmp(st, "ON") == 0);
      } else if (doc.containsKey("on")) {
        target = doc["on"].as<bool>();
      }
      if (target && voltageTripped) {
        Serial.println("[SAFETY] Blocked Line 2 ON command: mains voltage fault active");
        setRelay(2, false, "voltage");
      } else {
        setRelay(2, target, "manual");
      }
    }
  }
  // Panic Cutoff Command
  else if (strstr(topic, "/cmd/panic") != NULL) {
    panicCutoff();
  }
  // Rule Configuration Command
  else if (strstr(topic, "/config/rules") != NULL) {
    StaticJsonDocument<512> doc;
    if (!deserializeJson(doc, message)) {
      if (doc.containsKey("cap")) rules.cap = doc["cap"];
      if (doc.containsKey("capInverter")) rules.capInverter = doc["capInverter"];
      if (doc.containsKey("ov")) rules.ov = doc["ov"];
      if (doc.containsKey("uv")) rules.uv = doc["uv"];
      if (doc.containsKey("recover")) rules.recover = doc["recover"];
      if (doc.containsKey("hold")) rules.hold = doc["hold"];
      if (doc.containsKey("stagger")) rules.stagger = doc["stagger"];

      if (doc.containsKey("priority")) {
        int p0 = doc["priority"][0] | 1;
        rules.priority[0] = (p0 == 2) ? 2 : 1;
        rules.priority[1] = (rules.priority[0] == 1) ? 2 : 1;
        // Reset auto-shed state if priority mapping changed
        normalAutoShed = false;
        safeLoadStart = 0;
      }
      if (doc.containsKey("lineCaps")) {
        rules.lineCaps[0] = doc["lineCaps"][0];
        rules.lineCaps[1] = doc["lineCaps"][1];
      }
      if (doc.containsKey("quotas")) {
        rules.quotas[0] = doc["quotas"][0];
        rules.quotas[1] = doc["quotas"][1];
      }

      Serial.printf("[RULES] Updated! Priority: %d > %d | OV: %.0fV | UV: %.0fV | Rec: %.0fV | Cap: %.0fW | LineCaps: [%.0f, %.0f]W | Quotas: [%.1f, %.1f]kWh\n",
        rules.priority[0], rules.priority[1], rules.ov, rules.uv, rules.recover, rules.cap, rules.lineCaps[0], rules.lineCaps[1], rules.quotas[0], rules.quotas[1]);

      mqttClient.publish(TOPIC_RULES_APPLIED, message, true);
    }
  }
}

// ================= Connection Management =================
void connectWiFi() {
  Serial.printf("\n[WiFi] Connecting to %s ", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n[WiFi] Connected! IP: %s\n", WiFi.localIP().toString().c_str());
}

void connectMQTT() {
  while (!mqttClient.connected()) {
    Serial.print("[MQTT] Connecting to broker... ");

    // LWT set to "offline" (retained)
    if (mqttClient.connect(CLIENT_ID, MQTT_USER, MQTT_PASS, TOPIC_LWT, 1, true, "offline")) {
      Serial.println("CONNECTED!");

      // Announce online status
      mqttClient.publish(TOPIC_LWT, "online", true);

      // Subscribe to all control topics (supports both esp32_01 and esp01)
      mqttClient.subscribe("panel/esp32_01/line/1/cmd", 1);
      mqttClient.subscribe("panel/esp32_01/line/2/cmd", 1);
      mqttClient.subscribe("panel/esp32_01/cmd/panic", 1);
      mqttClient.subscribe("panel/esp32_01/config/rules", 1);
      mqttClient.subscribe("panel/esp01/line/1/cmd", 1);
      mqttClient.subscribe("panel/esp01/line/2/cmd", 1);
      mqttClient.subscribe("panel/esp01/cmd/panic", 1);
      mqttClient.subscribe("panel/esp01/config/rules", 1);

      // Sync initial states
      publishLineState(1, relay1State, "init");
      publishLineState(2, relay2State, "init");
    } else {
      Serial.printf("FAILED (rc=%d). Retrying in 2 seconds...\n", mqttClient.state());
      delay(2000);
    }
  }
}

// ================= Dual PZEM Telemetry & Autonomous Protection =================
void publishDualPzemTelemetry() {
  // Read PZEM 1
  float v1 = pzem1.voltage();
  float i1 = pzem1.current();
  float w1 = pzem1.power();
  float e1 = pzem1.energy();
  float hz1 = pzem1.frequency();
  float pf1 = pzem1.pf();

  if (isnan(v1))  v1 = 0.0;
  if (isnan(i1))  i1 = 0.0;
  if (isnan(w1))  w1 = 0.0;
  if (isnan(e1))  e1 = 0.0;
  if (isnan(hz1)) hz1 = 50.0;
  if (isnan(pf1)) pf1 = 1.0;

  // Read PZEM 2
  float v2 = pzem2.voltage();
  float i2 = pzem2.current();
  float w2 = pzem2.power();
  float e2 = pzem2.energy();
  float hz2 = pzem2.frequency();
  float pf2 = pzem2.pf();

  if (isnan(v2))  v2 = 0.0;
  if (isnan(i2))  i2 = 0.0;
  if (isnan(w2))  w2 = 0.0;
  if (isnan(e2))  e2 = 0.0;
  if (isnan(hz2)) hz2 = 50.0;
  if (isnan(pf2)) pf2 = 1.0;

  // Derive circuit apparent and reactive powers
  float va1 = v1 * i1;
  float var1 = sqrt(fmax(0.0, (va1 * va1) - (w1 * w1)));

  float va2 = v2 * i2;
  float var2 = sqrt(fmax(0.0, (va2 * va2) - (w2 * w2)));

  // Combined totals (Exact mathematical sums)
  float totalW = w1 + w2;
  float totalKwh = e1 + e2;
  float totalI = i1 + i2;
  float maxV = fmax(v1, v2);
  float minLiveV = (v1 > 50.0 && v2 > 50.0) ? fmin(v1, v2) : ((v1 > 50.0) ? v1 : v2);
  float dominantV = (maxV > 50.0) ? maxV : 0.0;

  // ---------------- AUTONOMOUS SAFETY LOGIC ----------------

  // 1. Voltage Protection (OV / UV Check across both PZEM channels)
  bool isOV = (maxV > rules.ov);
  bool isUV = (minLiveV > 50.0 && minLiveV < rules.uv);

  if (isOV || isUV) {
    safeVoltageStart = 0;
    if (!voltageTripped || relay1State || relay2State) {
      voltageTripped = true;
      float faultV = isOV ? maxV : minLiveV;
      Serial.printf("[SAFETY] Voltage trip triggered! V1: %.1fV | V2: %.1fV (OV=%.0f, UV=%.0f)\n", v1, v2, rules.ov, rules.uv);
      if (relay1State) setRelay(1, false, "voltage");
      if (relay2State) setRelay(2, false, "voltage");
      publishEvent("voltage_trip", 0, isOV ? "Overvoltage cut-off" : "Undervoltage cut-off", faultV);
    }
  } else if (dominantV >= rules.recover && dominantV <= (rules.ov - 3.0)) {
    if (voltageTripped) {
      if (safeVoltageStart == 0) {
        safeVoltageStart = millis();
      } else if (millis() - safeVoltageStart >= (unsigned long)rules.hold * 1000) {
        // Safe voltage maintained in normal band for hold duration
        voltageTripped = false;
        safeVoltageStart = 0;
        Serial.println("[SAFETY] Safe voltage restored. Recovering Priority Line...");
        setRelay(rules.priority[0], true, "normal");
        publishEvent("voltage_recovery", rules.priority[0], "Safe voltage restored after hold delay");
      }
    }
  } else {
    safeVoltageStart = 0;
  }

  // 2. Individual Line Overload Wattage Cutoff
  if (rules.lineCaps[0] > 0 && w1 > rules.lineCaps[0] && relay1State) {
    Serial.printf("[OVERLOAD] Line 1 wattage %.1fW exceeds cap %.0fW!\n", w1, rules.lineCaps[0]);
    setRelay(1, false, "overload");
    publishEvent("line_overload", 1, "Line 1 exceeded individual wattage ceiling", w1);
  }
  if (rules.lineCaps[1] > 0 && w2 > rules.lineCaps[1] && relay2State) {
    Serial.printf("[OVERLOAD] Line 2 wattage %.1fW exceeds cap %.0fW!\n", w2, rules.lineCaps[1]);
    setRelay(2, false, "overload");
    publishEvent("line_overload", 2, "Line 2 exceeded individual wattage ceiling", w2);
  }

  // 3. Individual Line Daily Energy Quota Trip (kWh)
  if (rules.quotas[0] > 0 && e1 >= rules.quotas[0] && relay1State) {
    Serial.printf("[QUOTA] Line 1 energy %.2fkWh reached daily quota %.1fkWh!\n", e1, rules.quotas[0]);
    setRelay(1, false, "quota");
    publishEvent("quota_trip", 1, "Line 1 exceeded daily energy quota", e1);
  }
  if (rules.quotas[1] > 0 && e2 >= rules.quotas[1] && relay2State) {
    Serial.printf("[QUOTA] Line 2 energy %.2fkWh reached daily quota %.1fkWh!\n", e2, rules.quotas[1]);
    setRelay(2, false, "quota");
    publishEvent("quota_trip", 2, "Line 2 exceeded daily energy quota", e2);
  }

  // 4. Staged Global Power Cap Load Shedding & Auto-Recovery
  int priorityLine  = (rules.priority[0] == 2) ? 2 : 1;
  int normalLine    = (priorityLine == 1) ? 2 : 1;
  bool normalIsOn   = (normalLine == 1) ? relay1State : relay2State;
  bool priorityIsOn = (priorityLine == 1) ? relay1State : relay2State;

  if (rules.cap > 0 && totalW > rules.cap) {
    safeLoadStart = 0; // Reset recovery timer immediately on overload

    if (normalIsOn) {
      // STAGE 1: Shed ONLY the non-priority line first and start settle timer
      Serial.printf("[SHED Stage 1] Total %.1fW > cap %.0fW. Shedding normal line %d first...\n", totalW, rules.cap, normalLine);
      setRelay(normalLine, false, "overload");
      normalAutoShed = true;
      normalShedMillis = millis();
      publishEvent("load_shed", normalLine, "Autonomous load shedding of normal line to preserve priority circuit", totalW);
    }
    else if (priorityIsOn && (millis() - normalShedMillis >= SHED_SETTLE_MS)) {
      // STAGE 2: Normal line is already OFF and settle window elapsed, but load STILL exceeds cap
      float priorityW = (priorityLine == 1) ? w1 : w2;
      Serial.printf("[SHED Stage 2] Load %.1fW (Priority: %.1fW) still exceeds cap %.0fW after normal line shed. Isolating priority line %d!\n", totalW, priorityW, rules.cap, priorityLine);
      setRelay(priorityLine, false, "overload");
      publishEvent("load_shed", priorityLine, "Global power cap breach: priority line alone exceeds limit", priorityW);
    }
  } else {
    normalShedMillis = 0;

    // AUTO-RECOVERY: Restore shedded normal line after safe hold delay
    // Only triggers if: line was auto-shed, is currently OFF, voltage is healthy, and priority line is ON
    if (normalAutoShed && !normalIsOn && !voltageTripped && priorityIsOn && rules.cap > 0) {
      float recoveryLimit = fmax(0.0, rules.cap - LOAD_RECOVERY_MARGIN);
      float normalQuota = rules.quotas[normalLine - 1];
      float normalEnergy = (normalLine == 1) ? e1 : e2;
      bool quotaOk = (normalQuota <= 0 || normalEnergy < normalQuota);

      if (totalW <= recoveryLimit && quotaOk) {
        if (safeLoadStart == 0) {
          safeLoadStart = millis();
          Serial.printf("[RECOVERY] Load %.1fW <= %.0fW threshold. Starting %ds hold timer for line %d...\n", totalW, recoveryLimit, rules.hold, normalLine);
        } else if (millis() - safeLoadStart >= (unsigned long)rules.hold * 1000) {
          normalAutoShed = false;
          safeLoadStart = 0;
          Serial.printf("[RECOVERY] Hold delay complete. Restoring normal line %d!\n", normalLine);
          setRelay(normalLine, true, "normal");
          publishEvent("load_recovery", normalLine, "Normal line restored after load dropped below cap", totalW);
        }
      } else {
        // Load climbed back above recovery threshold before hold timer finished
        safeLoadStart = 0;
      }
    }
  }

  // ---------------- TELEMETRY BROADCAST ----------------
  StaticJsonDocument<1024> doc;
  doc["v"]   = round(dominantV * 10.0) / 10.0;
  doc["i"]   = round(totalI * 100.0) / 100.0;
  doc["w"]   = round(totalW * 10.0) / 10.0;
  doc["hz"]  = round(hz1 * 10.0) / 10.0;
  doc["pf"]  = round(pf1 * 100.0) / 100.0;
  doc["va"]  = round((va1 + va2) * 10.0) / 10.0;
  doc["var"] = round((var1 + var2) * 10.0) / 10.0;
  doc["kwh"] = round(totalKwh * 1000.0) / 1000.0;
  doc["src"] = "grid";

  JsonArray linesArr = doc.createNestedArray("lines");

  // Line 1 PZEM Data
  JsonObject l1 = linesArr.createNestedObject();
  l1["id"]  = 1;
  l1["v"]   = round(v1 * 10.0) / 10.0;
  l1["i"]   = round(i1 * 100.0) / 100.0;
  l1["w"]   = round(w1 * 10.0) / 10.0;
  l1["hz"]  = round(hz1 * 10.0) / 10.0;
  l1["pf"]  = round(pf1 * 100.0) / 100.0;
  l1["va"]  = round(va1 * 10.0) / 10.0;
  l1["var"] = round(var1 * 10.0) / 10.0;
  l1["kwh"] = round(e1 * 1000.0) / 1000.0;

  // Line 2 PZEM Data
  JsonObject l2 = linesArr.createNestedObject();
  l2["id"]  = 2;
  l2["v"]   = round(v2 * 10.0) / 10.0;
  l2["i"]   = round(i2 * 100.0) / 100.0;
  l2["w"]   = round(w2 * 10.0) / 10.0;
  l2["hz"]  = round(hz2 * 10.0) / 10.0;
  l2["pf"]  = round(pf2 * 100.0) / 100.0;
  l2["va"]  = round(va2 * 10.0) / 10.0;
  l2["var"] = round(var2 * 10.0) / 10.0;
  l2["kwh"] = round(e2 * 1000.0) / 1000.0;

  char jsonBuffer[1024];
  serializeJson(doc, jsonBuffer);
  mqttClient.publish(TOPIC_TELEMETRY, jsonBuffer);
}

// ================= Setup & Main Loop =================
void setup() {
  Serial.begin(115200);
  delay(100);

  Serial.println("\n==============================================");
  Serial.println("  ESP32 Smart AC Dual-PZEM Load Controller    ");
  Serial.println("==============================================");

  // Relay initialization (Safe default OFF at boot)
  pinMode(RELAY_1_PIN, OUTPUT);
  pinMode(RELAY_2_PIN, OUTPUT);
  digitalWrite(RELAY_1_PIN, LOW);
  digitalWrite(RELAY_2_PIN, LOW);

  // Initialize hardware serial interfaces for dual PZEMs
  PzemSerial1.begin(9600, SERIAL_8N1, PZEM1_RX_PIN, PZEM1_TX_PIN);
  PzemSerial2.begin(9600, SERIAL_8N1, PZEM2_RX_PIN, PZEM2_TX_PIN);

  buildTopicStrings();
  connectWiFi();

  // EMQX TLS configuration (Insecure/skip cert verification for testing)
  netClient.setInsecure();
  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setCallback(onMqttMessage);
  mqttClient.setBufferSize(1024);

  connectMQTT();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }

  if (!mqttClient.connected()) {
    connectMQTT();
  }
  mqttClient.loop();

  unsigned long currentMillis = millis();
  if (currentMillis - lastTelemetryMillis >= TELEMETRY_INTERVAL) {
    lastTelemetryMillis = currentMillis;
    publishDualPzemTelemetry();
  }
}
