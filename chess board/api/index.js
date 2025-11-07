// Vercel serverless function entry point
// Exports the Express app to handle all API routes
// Vercel will automatically route /api/* requests to this function

const app = require('../server/server');

// Export the Express app - Vercel will handle it as a serverless function
module.exports = app;
