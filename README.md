# SiteScore AI - Backend Server

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file in this directory with:
```
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
JWT_SECRET=your_super_secret_jwt_key
PORT=5000
OPENAI_API_KEY=your_openai_api_key
```

3. Run the server:
```bash
npm run dev
```

The server will start on `http://localhost:5000`

## API Endpoints

### Authentication
- POST `/api/auth/signup` - Register new user
- POST `/api/auth/login` - Login user
- GET `/api/auth/me` - Get current user (Protected)

### Scans
- POST `/api/scan` - Create new scan (Protected)
- GET `/api/scan/my-scans` - Get user's scans (Protected)
- GET `/api/scan/stats` - Get dashboard stats (Protected)
