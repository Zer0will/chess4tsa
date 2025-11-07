// API configuration helper
// Detects the environment and returns the appropriate API base URL
// Works for both local development and production (Vercel)

function getApiBase() {
  // In production (Vercel), use relative URLs or current origin
  if (typeof window !== 'undefined') {
    // Browser environment - use current origin
    return window.location.origin;
  }
  // Server-side or Node.js environment
  return process.env.API_BASE_URL || process.env.VERCEL_URL 
    ? `https://${process.env.VERCEL_URL}` 
    : 'http://localhost:3001';
}

// Export for use in frontend
if (typeof window !== 'undefined') {
  window.API_BASE = getApiBase();
}

module.exports = { getApiBase };

