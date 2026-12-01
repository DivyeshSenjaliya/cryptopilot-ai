# CryptoPilot AI — Crypto Miner & BTC Miner (macOS + Android APK)

An open-source **CPU-only Crypto Miner & BTC Miner** powered by **XMRig (RandomX)**, **Next.js**, **Express + Socket.IO**, **Neon PostgreSQL**, and a native **Android ARM64 APK**.

Mine **Bitcoin (BTC)**, **Litecoin (LTC)**, **Dogecoin (DOGE)**, **Solana (SOL)**, and **Monero (XMR)** with zero GPU usage and zero browser `localStorage`.

---

## Key Features

- **BTC Miner & Multi-Coin Payouts**: Mine RandomX (`rx/0`) on CPU and receive payouts in **BTC**, **LTC**, **DOGE**, **SOL** (via Unmineable) or **XMR** (via MoneroOcean).
- **Native Android Crypto Miner APK**: Standalone Kotlin Android app (`arm64-v8a`) with embedded `libxmrig.so`, foreground mining service, and **Auto-Rotate (`ALL`)** mode (`LTC → DOGE → SOL → BTC`).
- **Multi-Tab Web Dashboard**: Run and monitor multiple coin sessions in separate browser tabs with dynamic XMRig HTTP API port allocation.
- **Zero Local Storage & Zero GPU Use**: All settings, wallet addresses, sessions, and logs are persisted in **Neon PostgreSQL** via Prisma; GPU flags (`--opencl`, `--cuda`) are disabled.
- **Live Crypto Mining Logs & Stats**: Real-time hashrate, accepted/rejected shares, and filtered crypto-only logs over Socket.IO.
- **Pool Rewards Sync**: One-click live balance and payout threshold sync for Unmineable (`BTC`, `LTC`, `DOGE`, `SOL`) and MoneroOcean (`XMR`).
- **AI Mining Assistant**: Optional OpenAI-powered hardware compatibility and profitability recommendations.

---

## Supported Coins

| Coin | Symbol | Algorithm | Pool | Payout Type |
|------|--------|-----------|------|-------------|
| Bitcoin | `BTC` | RandomX (`rx/0`) | `rx.unmineable.com:3333` | BTC Payout |
| Litecoin | `LTC` | RandomX (`rx/0`) | `rx.unmineable.com:3333` | LTC Payout (Fastest threshold) |
| Dogecoin | `DOGE` | RandomX (`rx/0`) | `rx.unmineable.com:3333` | DOGE Payout |
| Solana | `SOL` | RandomX (`rx/0`) | `rx.unmineable.com:3333` | SOL Payout |
| Monero | `XMR` | RandomX (`rx/0`) | `gulf.moneroocean.stream:10001` | Direct XMR |

---

## Requirements

- **macOS** (Apple Silicon or Intel)
- **Node.js 20+**
- **XMRig** (`brew install xmrig`)
- **PostgreSQL** database (e.g., [Neon](https://neon.tech) serverless Postgres)
- *(Optional for Android APK)* Java 17 + Android SDK & NDK

---

## Quick Start (Web Dashboard + Backend)

```bash
git clone https://github.com/DivyeshSenjaliya/cryptopilot-ai.git
cd cryptopilot-ai
npm install
```

Configure `backend/.env`:

```env
PORT=3001
DATABASE_URL="postgresql://USER:PASSWORD@HOST/neondb?sslmode=require"
XMRIG_PATH=/opt/homebrew/bin/xmrig
XMRIG_API_PORT=3002
OPENAI_API_KEY=your_openai_key_optional
```

Push the Prisma schema to PostgreSQL and start the app:

```bash
npm run db:generate
npm run db:push
npm run dev
```

Open `http://localhost:3000`, enter your wallet address, and click **Start Mining**.

---

## Android Crypto Miner APK (`android/`)

The `android/` folder contains a standalone Kotlin app that embeds cross-compiled `xmrig` (`arm64-v8a`) as `libxmrig.so`:

- Supports **ALL (Auto-Rotate)** mode (`LTC → DOGE → SOL → BTC` every 15 minutes) or single-coin mining.
- Runs inside a foreground service with persistent notification and live hashrate/share stats.
- Includes live Unmineable **Pool Rewards Sync**.

---

## Architecture

```text
cryptopilot-ai/
├── frontend/          # Next.js 14 + React + Tailwind CSS (Dashboard, Tools, AI, Settings)
├── backend/           # Express + TypeScript + Socket.IO + Prisma (PostgreSQL)
│   ├── src/hardware/  # macOS CPU/system detection (CPU-only mode)
│   ├── src/mining/    # XMRig process manager & HTTP stats monitor
│   └── src/routes/    # REST API (mining, coins, rewards, hardware, ai, settings)
└── android/           # Native Android (Kotlin) on-device RandomX miner app
```

---

## Disclaimer

For educational and personal use. Cryptocurrency mining uses CPU power and electricity; always verify profitability and device temperatures before mining.

## License

MIT License
