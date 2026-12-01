# CryptoPilot AI

Personal AI-Powered Cryptocurrency Mining Application for macOS.

## Features

- **Hardware Detection**: Automatic detection of CPU, GPU, and system capabilities
- **AI Mining Recommendations**: OpenAI-powered analysis of profitable coins for your hardware
- **Real Mining**: Actual XMRig CPU mining with RandomX algorithm
- **Live Monitoring**: Real-time hashrate, shares, and pool connection status
- **Reward Tracking**: Pool balance synchronization and payout history
- **Approval Workflow**: Explicit user approval required before mining starts

## Requirements

- macOS (Apple Silicon or Intel)
- Node.js 20+
- XMRig installed (`brew install xmrig`)
- OpenAI API key (for AI features)

## Quick Start

```bash
# Clone and install
cd cryptopilot-ai
npm install

# Configure environment
cp backend/.env.example backend/.env
# Edit backend/.env with your settings

# Initialize database
npm run db:generate
npm run db:push

# Start development servers
npm run dev
```

## Configuration

Edit `backend/.env`:

```env
PORT=3001
DATABASE_URL="file:./data/dev.db"
OPENAI_API_KEY=your_openai_key
XMRIG_PATH=/usr/local/bin/xmrig
XMRIG_API_PORT=3000
XMRIG_API_TOKEN=your_secure_token
MINING_POOL_URL=gulf.moneroocean.stream
MINING_POOL_PORT=10001
DEFAULT_CPU_THREAD_LIMIT=50
DEFAULT_ELECTRICITY_COST_KWH=0.12
```

## Usage

1. Open http://localhost:3000
2. Go to **Settings** → Enter your wallet address and OpenAI API key
3. Go to **Mining Tools** → Configure mining (coin, pool, threads)
4. Click **Generate Preview** → Review configuration
5. Click **Approve & Ready to Mine**
6. Click **Start Mining**

## Hardware Compatibility

| Hardware | CPU Mining | GPU Mining |
|----------|------------|------------|
| Apple Silicon (M1/M2/M3/M4/M5) | ✅ RandomX via XMRig | ❌ Metal API incompatible |
| Intel Mac with AMD GPU | ✅ RandomX | ⚠️ OpenCL (limited support) |
| Intel Mac with NVIDIA GPU | ✅ RandomX | ❌ No CUDA on macOS |

## Architecture

```
cryptopilot-ai/
├── frontend/          # Next.js + React + TypeScript
│   ├── src/
│   │   ├── app/       # Pages (Dashboard, Tools, AI, Settings)
│   │   ├── components/
│   │   ├── hooks/     # Custom React hooks
│   │   └── services/
├── backend/           # Express + TypeScript
│   ├── src/
│   │   ├── ai/        # OpenAI integration
│   │   ├── hardware/  # macOS hardware detection
│   │   ├── coins/     # Coin data & profitability
│   │   ├── mining/    # Process manager & monitor
│   │   ├── pools/     # Pool API integrations
│   │   ├── rewards/   # Balance & payout tracking
│   │   ├── database/  # Prisma + SQLite
│   │   └── routes/    # API endpoints
│   └── prisma/        # Database schema
└── data/              # SQLite database
```

## API Endpoints

### System
- `GET /api/system/hardware` - Hardware detection
- `GET /api/system/compatibility` - Mining compatibility report

### Coins
- `GET /api/coins/supported` - Supported cryptocurrencies
- `POST /api/coins/recommendations` - Profitability calculations

### Mining
- `POST /api/mining/config/preview` - Generate miner config preview
- `POST /api/mining/config/approve` - Approve configuration
- `POST /api/mining/start` - Start mining
- `POST /api/mining/stop` - Stop mining
- `GET /api/mining/status` - Session status
- `GET /api/mining/stats` - Live mining stats
- `GET /api/mining/logs` - Miner logs

### Rewards
- `GET /api/rewards/balance` - Pool balance
- `GET /api/rewards/payouts` - Payout history
- `POST /api/rewards/sync` - Sync with pool API

### AI
- `POST /api/ai/recommend` - AI mining recommendation
- `POST /api/ai/chat` - AI chat assistant

### Settings
- `GET /api/settings` - Get all settings
- `PUT /api/settings` - Update setting
- `POST /api/settings/bulk` - Bulk update

## Security

- Localhost-only binding (127.0.0.1)
- No private key storage (only public wallet addresses)
- No arbitrary command execution (fixed argument arrays)
- Process isolation with graceful shutdown
- API token authentication for miner API

## Development

```bash
# Frontend only
npm run dev:frontend

# Backend only
npm run dev:backend

# Database studio
npm run db:studio

# Linting
npm run lint

# Build
npm run build
```

## Disclaimer

This is a personal mining application for educational and personal use. Cryptocurrency mining involves financial risk, hardware wear, and electricity costs. Always calculate profitability before mining. The authors are not responsible for any losses or hardware damage.

## License

MIT License - Personal use only.