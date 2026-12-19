# KrishiHub 🌾

**AI-Driven IoT-Integrated Crop Residue Management and Smart Agricultural Machinery Monitoring Platform**

---

## The Problem

Every post-harvest season, farmers burn millions of tonnes of paddy straw because CRM machines never arrive on time. The booking system is telephone-based, no one tracks machines, and no one rewards farmers for not burning.

## What KrishiHub Does

- Farmer books a CRM machine via **voice, WhatsApp, SMS, AI copilot, or web form** in Bengali, Hindi, Punjabi, or English
- **AI allocation engine** (OR-Tools CP-SAT) assigns the optimal machine based on distance, health, and harvest urgency
- Machine streams **live sensor data** (GPS, temperature, vibration, fuel) via MQTT → real-time admin dashboard
- **Satellite Fire Sentinel** (NASA VIIRS) detects burning near active bookings and auto-dispatches response
- **XGBoost fraud detection** scores every completed booking using GPS track + vibration profile
- **Green Credits** issued automatically to farmers who complete verified non-burning bookings → redeemable via UPI

---

## Architecture

```
Farmer (Voice/WhatsApp/SMS/Form)
        ↓ HTTPS REST
Node.js + Express API (Port 3001)
  ├── MQTT Subscriber ← IoT Simulator / Real ESP32
  ├── Socket.io Server → Admin Dashboard (live)
  └── REST calls ↔ Python FastAPI AI Engine (Port 8000)
        ├── IsolationForest  — anomaly detection
        ├── LinearRegression — predictive maintenance
        ├── OR-Tools CP-SAT  — machine allocation
        ├── XGBoost          — fraud detection
        └── Gemini 1.5 Flash + FAISS — multilingual RAG copilot
                ↕
        Supabase (PostgreSQL) — 30+ tables
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14, TypeScript, Tailwind CSS, Leaflet.js, Recharts, Socket.io-client |
| Backend | Node.js, Express, Socket.io, MQTT, Supabase JS, Twilio, Firebase Admin |
| AI Engine | Python, FastAPI, scikit-learn, XGBoost, OR-Tools, Gemini 1.5 Flash, FAISS, sentence-transformers |
| Database | Supabase (PostgreSQL), 30+ tables, 8 migration phases |
| IoT | MQTT (Mosquitto), ESP32 + MPU-6050 + NEO-6M + SIM800L (hardware design) |
| Infra | Docker, docker-compose |

---

## Getting Started

### Prerequisites
- Docker + Docker Compose
- Node.js 18+
- Python 3.11+

### Setup

```bash
# 1. Clone the repo
git clone https://github.com/srijeetabose/KrishiHub.git
cd KrishiHub

# 2. Copy env file and fill in your keys
cp .env.example .env

# 3. Start everything
docker-compose up

# Or run services individually:
# Backend
cd apps/api && npm install && npm run dev

# Frontend
cd apps/web && npm install && npm run dev

# AI Engine
cd services/ai-engine && pip install -r requirements.txt && uvicorn main:app --reload
```

### Environment Variables

Copy `.env.example` to `.env` and fill in:
- `SUPABASE_URL` and keys — from your Supabase project
- `GEMINI_API_KEY` — from https://aistudio.google.com (free)
- `FIRMS_MAP_KEY` — from https://firms.modaps.eosdis.nasa.gov/api/key/ (free)
- `MQTT_BROKER_URL` — default uses public test.mosquitto.org

---

## Features

- ✅ 5-channel farmer booking (voice, WhatsApp, SMS, AI copilot, form)
- ✅ 4 language support (Bengali, Hindi, Punjabi, English)
- ✅ Live IoT dashboard — 50 machines, real-time map + sensor graphs
- ✅ MQTT pipeline with overheat / vibration / geofence / fuel alerts
- ✅ OR-Tools CP-SAT + 2-opt machine allocation engine
- ✅ NASA VIIRS satellite fire detection + NBR burn confirmation
- ✅ IsolationForest anomaly detection + LinearRegression maintenance prediction
- ✅ XGBoost fraud scoring with SHAP explainability
- ✅ GPS track + vibration-based tamper-proof work verification
- ✅ Green Credits wallet → UPI redemption
- ✅ Gemini 1.5 Flash + FAISS RAG for scheme queries
- ✅ Swagger API docs at `/docs`
- ✅ Fully containerised with Docker

---

## License

[MIT](LICENSE)
