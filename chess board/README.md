# Chess Game - Vercel Deployment Ready

A full-stack chess game application ready for deployment on Vercel with MongoDB integration.

## Quick Start

### Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   Create a `.env` file in the project root:
   ```
   MONGODB_URI=your_mongodb_connection_string
   DB_NAME=tsa-chess
   PORT=3001
   DISABLE_DB=false
   ```

3. **Start the server:**
   ```bash
   npm start
   ```

4. **Open the application:**
   - Open `index.html` in your browser, or
   - Use a local server (e.g., `python -m http.server 8000`)

### Deploy to Vercel

See [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md) for detailed deployment instructions.

**Quick deployment steps:**
1. Install Vercel CLI: `npm i -g vercel`
2. Navigate to project: `cd "chess board"`
3. Deploy: `vercel`
4. Add environment variables in Vercel dashboard
5. Connect your custom domain (optional)

## Features

- ✅ User authentication (signup/login)
- ✅ Chess game with AI opponent
- ✅ Points and leaderboard system
- ✅ User profiles and statistics
- ✅ Admin panel
- ✅ Stripe payment integration (optional)
- ✅ MongoDB database integration
- ✅ Responsive design

## Project Structure

```
chess board/
├── api/
│   └── index.js              # Vercel serverless function entry
├── server/
│   ├── server.js            # Express server (local + Vercel)
│   └── settings.json        # Settings fallback
├── js/
│   └── api-config.js       # Dynamic API URL helper
├── images/                  # Chess images
├── admin/                   # Admin panel
├── index.html              # Home/login page
├── play.html               # Game page
├── profile.html            # User profile
├── leaderboard.html        # Leaderboard
├── points.html             # Points rules
├── app.js                  # Shared utilities
├── script.js               # Game logic
├── style.css               # Styling
├── vercel.json             # Vercel configuration
└── package.json            # Dependencies
```

## Environment Variables

### Required
- `MONGODB_URI` - MongoDB connection string
- `DB_NAME` - Database name (default: `tsa-chess`)

### Optional
- `PORT` - Server port (default: `3001`, auto-set by Vercel)
- `DISABLE_DB` - Set to `true` to disable database (uses local storage)
- `STRIPE_SECRET_KEY` - Stripe secret key for payments
- `STRIPE_WEBHOOK_SECRET` - Stripe webhook secret

## API Endpoints

- `GET /api/health` - Health check
- `POST /api/signup` - Create account
- `POST /api/login` - Login
- `GET /api/users/top?limit=10` - Top users leaderboard
- `GET /api/users/:username` - Get user profile
- `POST /api/users/:username/stats` - Update game stats
- `GET /api/settings/price` - Get fundraising price
- `POST /api/admin/price` - Set fundraising price (admin)
- `GET /api/stats/users` - Total registered users
- `GET /api/stats/distinct-players` - Players who have played

## Technology Stack

- **Frontend**: HTML, CSS, JavaScript
- **Backend**: Node.js, Express.js
- **Database**: MongoDB (via MongoDB Atlas)
- **Deployment**: Vercel
- **Payments**: Stripe (optional)

## Notes

- The application automatically detects the environment (local vs production)
- API URLs are dynamically configured based on the current domain
- Works seamlessly on both localhost and production domains
- MongoDB connection is optional (can run with local storage fallback)

## Support

For deployment issues, see [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md)

For MongoDB setup, visit [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)

