#pragma once

// Copy this file to `secrets.h` in the same folder (`firmware/secrets.h`)
// and fill in your real Wi-Fi & MQTT credentials.
// `secrets.h` is excluded by .gitignore so credentials are never committed.

#define SECRET_WIFI_SSID   "YOUR_WIFI_SSID"
#define SECRET_WIFI_PASS   "YOUR_WIFI_PASSWORD"

#define SECRET_MQTT_BROKER "your-cluster.emqxsl.com"
#define SECRET_MQTT_PORT   8883
#define SECRET_MQTT_USER   "YOUR_MQTT_USERNAME"
#define SECRET_MQTT_PASS   "YOUR_MQTT_PASSWORD"
