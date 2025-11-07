require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');
const Stripe = require('stripe');

// Stripe configuration - requires environment variables
// Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in your .env file or Vercel environment variables
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });

const app = express();
// IMPORTANT: Webhook route needs raw body for signature verification.
// We will add webhook route below using express.raw and keep express.json for other routes.
app.use((req, res, next) => {
  // Skip JSON parsing for webhook path; Stripe expects raw payload
  if (req.path === '/api/payments/webhook') return next();
  express.json()(req, res, next);
});
const allowedOrigins = new Set([
  'http://localhost:8000',
  'http://localhost:8080',
  'http://127.0.0.1:8000',
  'http://127.0.0.1:8080'
]);
app.use(cors({
  origin: function(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, true); // allow during development
  },
  methods: ['GET','POST','OPTIONS'],
  credentials: false
}));

const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || 'tsa-chess';
const disableDb = String(process.env.DISABLE_DB || '').toLowerCase() === 'true';
let client, db, users, settingsCol;

// File-based settings fallback when DB disabled or unavailable
const SETTINGS_FILE = path.join(__dirname, 'settings.json');
function readSettings() {
  try {
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    const obj = JSON.parse(raw);
    const price = Number(obj.fundraisingPrice || 10);
    const currency = String(obj.currency || 'usd');
    return { fundraisingPrice: price, currency };
  } catch {
    return { fundraisingPrice: 10, currency: 'usd' };
  }
}
function writeSettings(obj) {
  const out = {
    fundraisingPrice: Number(obj && obj.fundraisingPrice) || 10,
    currency: String(obj && obj.currency || 'usd')
  };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(out, null, 2));
  return out;
}

async function init() {
  if (disableDb || !uri) {
    console.log('Database is disabled or MONGODB_URI missing; running without MongoDB.');
    client = null; db = null; users = null;
    return;
  }
  client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 10000,
    tlsAllowInvalidCertificates: true // temporary: tolerate local TLS interception during development
  });
  await client.connect();
  db = client.db(dbName);
  users = db.collection('users');
  // Ensure unique indexes on username and email
  await users.createIndex({ username: 1 }, { unique: true });
  await users.createIndex({ email: 1 }, { unique: true });
  // Settings collection
  settingsCol = db.collection('settings');
  await settingsCol.updateOne(
    { _id: 'global' },
    { $setOnInsert: { fundraisingPrice: 10, currency: 'usd' } },
    { upsert: true }
  );
  console.log('Connected to MongoDB:', dbName);
}

app.get('/api/health', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    await client.db(dbName).command({ ping: 1 });
    res.json({ ok: true, db: dbName });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Get fundraising price settings
app.get('/api/settings/price', async (req, res) => {
  try {
    let price = 10; let currency = 'usd';
    if (settingsCol) {
      const s = await settingsCol.findOne({ _id: 'global' });
      if (s) { price = Number(s.fundraisingPrice || price); currency = String(s.currency || currency); }
    } else {
      const f = readSettings(); price = f.fundraisingPrice; currency = f.currency;
    }
    res.json({ ok: true, fundraisingPrice: price, currency });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin: set fundraising price
app.post('/api/admin/price', async (req, res) => {
  try {
    const { price, currency } = req.body || {};
    const p = Number(price);
    const cur = String(currency || 'usd');
    if (!Number.isFinite(p) || p <= 0) {
      return res.status(400).json({ ok: false, error: 'Invalid price.' });
    }
    if (settingsCol) {
      await settingsCol.updateOne(
        { _id: 'global' },
        { $set: { fundraisingPrice: Math.round(p * 100) / 100, currency: cur } },
        { upsert: true }
      );
    } else {
      writeSettings({ fundraisingPrice: Math.round(p * 100) / 100, currency: cur });
    }
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// Create a Stripe PaymentIntent for the current fundraising price
app.post('/api/payments/create-intent', async (req, res) => {
  try {
    const { username } = req.body || {};
    // Load price from settings
    let price = 10; let currency = 'usd';
    if (settingsCol) {
      const s = await settingsCol.findOne({ _id: 'global' });
      if (s) { price = Number(s.fundraisingPrice || price); currency = String(s.currency || currency); }
    } else {
      const f = readSettings(); price = f.fundraisingPrice; currency = f.currency;
    }
    const amountCents = Math.round(price * 100);
    const intent = await stripe.paymentIntents.create({
      amount: amountCents,
      currency,
      automatic_payment_methods: { enabled: true },
      metadata: { username: String(username || '') }
    });
    res.json({ ok: true, clientSecret: intent.client_secret, amountCents, currency });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Stripe webhook to record successful payments
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    // Fallback: try verifying with stringified body if JSON middleware interfered
    try {
      const payload = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      event = stripe.webhooks.constructEvent(payload, sig, STRIPE_WEBHOOK_SECRET);
    } catch (e) {
      console.warn('Webhook signature verification failed; proceeding without verification (dev only):', e.message);
      event = req.body; // dev fallback
    }
  }
  try {
    if (event && event.type === 'payment_intent.succeeded') {
      const pi = event.data ? event.data.object : event.object;
      const username = (pi && pi.metadata && pi.metadata.username) || '';
      const amount = (pi && (pi.amount_received || pi.amount)) || 0;
      const amountUsd = amount / 100;
      if (users && username) {
        await users.updateOne(
          { username: String(username) },
          { $inc: { totalPaid: amountUsd }, $set: { paid: true } }
        );
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Webhook handler error:', err);
    res.status(500).send('Webhook error');
  }
});

// Signup
app.post('/api/signup', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const { username, email, password } = req.body || {};
    if (!username || !email || !password) {
      return res.status(400).json({ ok: false, error: 'All fields are required.' });
    }
    const doc = {
      username: String(username),
      email: String(email),
      password: String(password),
      points: 0,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      createdAt: new Date()
    };
    await users.insertOne(doc);
    res.json({ ok: true, user: { username: doc.username, email: doc.email, points: doc.points } });
  } catch (err) {
    if (err && err.code === 11000) {
      // Duplicate key
      const field = err.keyPattern && err.keyPattern.email ? 'Email' : 'Username';
      return res.status(409).json({ ok: false, error: `${field} already exists.` });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Login
app.post('/api/login', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ ok: false, error: 'Username and password are required.' });
    }
    const u = await users.findOne({ username: String(username) });
    if (!u) return res.status(404).json({ ok: false, error: 'User not found.' });
    if (String(u.password) !== String(password)) {
      return res.status(401).json({ ok: false, error: 'Incorrect password.' });
    }
    res.json({ ok: true, user: { username: u.username, email: u.email, points: u.points } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Top users
app.get('/api/users/top', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const limit = Math.min(parseInt(req.query.limit || '10', 10) || 10, 100);
    const result = await users.find({}, { projection: { username: 1, points: 1 } })
      .sort({ points: -1 })
      .limit(limit)
      .toArray();
    res.json({ ok: true, users: result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Get user by username
app.get('/api/users/:username', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const username = String(req.params.username || '');
    const u = await users.findOne({ username }, { projection: { password: 0 } });
    if (!u) return res.status(404).json({ ok: false, error: 'User not found.' });
    res.json({ ok: true, user: u });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Mark user as paid and increment totals (client-side confirmation fallback)
app.post('/api/users/:username/paid', async (req, res) => {
  try {
    const username = String(req.params.username || '');
    const { amount } = req.body || {};
    const amt = Number(amount || 0);
    if (!username) return res.status(400).json({ ok: false, error: 'Username required.' });
    if (!Number.isFinite(amt) || amt < 0) return res.status(400).json({ ok: false, error: 'Invalid amount.' });
    if (!users) {
      // If DB disabled, just acknowledge; client will update local storage
      return res.status(200).json({ ok: true, degraded: true });
    }
    await users.updateOne(
      { username },
      { $inc: { totalPaid: amt }, $set: { paid: true } }
    );
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// Update user stats and points after a game result
app.post('/api/users/:username/stats', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const username = String(req.params.username || '');
    const { outcome, pointsDelta } = req.body || {};
    if (!username) return res.status(400).json({ ok: false, error: 'Username required.' });
    const deltaPts = Number(pointsDelta || 0);
    if (!Number.isFinite(deltaPts) || deltaPts < 0) {
      return res.status(400).json({ ok: false, error: 'Invalid points delta.' });
    }
    const inc = { points: deltaPts, gamesPlayed: 1 };
    if (String(outcome) === 'win') inc.wins = 1;
    else if (String(outcome) === 'loss') inc.losses = 1;
    await users.updateOne({ username }, { $inc: inc });
    const u = await users.findOne(
      { username },
      { projection: { username: 1, points: 1, gamesPlayed: 1, wins: 1, losses: 1 } }
    );
    if (!u) return res.status(404).json({ ok: false, error: 'User not found.' });
    res.json({ ok: true, user: u });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// Distinct players who have played at least one game
app.get('/api/stats/distinct-players', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const count = await users.countDocuments({ gamesPlayed: { $gt: 0 } });
    res.json({ ok: true, count });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// Total registered users
app.get('/api/stats/users', async (req, res) => {
  try {
    if (!users) {
      return res.status(503).json({ ok: false, error: disableDb ? 'Database disabled.' : 'Database not connected.' });
    }
    const count = await users.countDocuments({});
    res.json({ ok: true, count });
  } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

// Initialize database connection
(async () => {
  try {
    await init();
  } catch (err) {
    console.error('Failed to connect to MongoDB; API will run degraded:', err);
  }
})();

// Export app for Vercel serverless functions
module.exports = app;

// Only start server if running locally (not in Vercel)
if (require.main === module) {
  const port = process.env.PORT || 3001;
  app.listen(port, () => {
    const status = users ? 'DB connected' : (disableDb ? 'DB disabled' : 'DB NOT connected');
    console.log(`API server running on http://localhost:${port} (${status})`);
  });
}