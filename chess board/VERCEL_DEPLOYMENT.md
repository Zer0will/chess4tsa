# Vercel Deployment Guide

This guide will help you deploy the Chess Game application to Vercel and connect it to your custom domain.

## Prerequisites

1. **Vercel Account**: Sign up at [vercel.com](https://vercel.com)
2. **MongoDB Atlas Account**: Set up a free MongoDB Atlas cluster (see MongoDB setup below)
3. **Domain**: Your custom domain (optional but recommended)

## Step 1: Set Up MongoDB Atlas

1. Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register)
2. Create a free account and cluster (M0 tier)
3. Create a database user:
   - Go to "Database Access" → "Add New Database User"
   - Set username and password (save these!)
   - Set privileges to "Read and write to any database"
4. Configure network access:
   - Go to "Network Access" → "Add IP Address"
   - Click "Allow Access from Anywhere" (or add specific IPs)
5. Get your connection string:
   - Click "Connect" on your cluster
   - Choose "Connect your application"
   - Copy the connection string (looks like: `mongodb+srv://username:password@cluster.mongodb.net/`)

## Step 2: Prepare Your Project

The project is already configured for Vercel deployment. The following files have been set up:

- `vercel.json` - Vercel configuration
- `api/index.js` - Serverless function entry point
- `js/api-config.js` - Dynamic API URL configuration
- All frontend files updated to use dynamic API URLs

## Step 3: Deploy to Vercel

### Option A: Deploy via Vercel CLI

1. Install Vercel CLI:
   ```bash
   npm i -g vercel
   ```

2. Navigate to the project directory:
   ```bash
   cd "chess board"
   ```

3. Login to Vercel:
   ```bash
   vercel login
   ```

4. Deploy:
   ```bash
   vercel
   ```

5. Follow the prompts:
   - Link to existing project or create new
   - Confirm project settings
   - Deploy to production? (Yes)

### Option B: Deploy via GitHub

1. Push your code to GitHub
2. Go to [vercel.com](https://vercel.com)
3. Click "Add New Project"
4. Import your GitHub repository
5. Configure project:
   - Framework Preset: Other
   - Root Directory: `chess board` (if your repo root is one level up)
   - Build Command: (leave empty)
   - Output Directory: (leave empty)
6. Click "Deploy"

## Step 4: Configure Environment Variables

After deployment, configure environment variables in Vercel:

1. Go to your project in Vercel dashboard
2. Navigate to "Settings" → "Environment Variables"
3. Add the following variables:

   **Required:**
   - `MONGODB_URI` - Your MongoDB Atlas connection string
   - `DB_NAME` - Database name (default: `tsa-chess`)

   **Optional:**
   - `PORT` - Server port (Vercel handles this automatically)
   - `DISABLE_DB` - Set to `true` to disable database (default: `false`)
   - `STRIPE_SECRET_KEY` - Your Stripe secret key (if using payments)
   - `STRIPE_WEBHOOK_SECRET` - Your Stripe webhook secret (if using payments)

4. **Important**: After adding environment variables, redeploy your project:
   - Go to "Deployments"
   - Click the three dots on the latest deployment
   - Select "Redeploy"

## Step 5: Connect Your Custom Domain

1. In Vercel dashboard, go to your project
2. Navigate to "Settings" → "Domains"
3. Click "Add Domain"
4. Enter your domain name (e.g., `yourdomain.com`)
5. Follow the DNS configuration instructions:
   - Add a CNAME record pointing to `cname.vercel-dns.com`
   - Or add an A record with the IP address provided
6. Wait for DNS propagation (can take up to 48 hours, usually much faster)
7. Vercel will automatically provision SSL certificates

### DNS Configuration Examples

**For root domain (yourdomain.com):**
- Type: A
- Name: @
- Value: (IP address from Vercel)

**For subdomain (www.yourdomain.com):**
- Type: CNAME
- Name: www
- Value: cname.vercel-dns.com

## Step 6: Verify Deployment

1. Visit your Vercel deployment URL or custom domain
2. Test the application:
   - Create an account
   - Login
   - Play a game
   - Check leaderboard

## Troubleshooting

### API Not Working
- Check that environment variables are set correctly
- Verify MongoDB connection string is correct
- Check Vercel function logs in the dashboard

### CORS Errors
- The `vercel.json` already includes CORS headers
- Make sure your domain is allowed in MongoDB Atlas network access

### Database Connection Issues
- Verify `MONGODB_URI` is set correctly
- Check MongoDB Atlas network access settings
- Ensure database user has correct permissions

### Static Files Not Loading
- Verify file paths are correct (relative paths)
- Check that images and assets are in the correct directories

## Project Structure

```
chess board/
├── api/
│   └── index.js          # Vercel serverless function entry
├── server/
│   └── server.js         # Express server (works for both local and Vercel)
├── js/
│   └── api-config.js    # Dynamic API URL configuration
├── vercel.json          # Vercel configuration
├── index.html           # Home page
├── play.html            # Game page
├── profile.html         # User profile
├── leaderboard.html     # Leaderboard
├── points.html          # Points page
└── admin/
    └── index.html       # Admin panel
```

## Local Development

To run locally:

1. Create a `.env` file in the `chess board` directory:
   ```
   MONGODB_URI=your_mongodb_connection_string
   DB_NAME=tsa-chess
   PORT=3001
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open `index.html` in a browser or use a local server

## Support

For issues or questions:
- Check Vercel logs in the dashboard
- Review MongoDB Atlas connection logs
- Verify all environment variables are set correctly

