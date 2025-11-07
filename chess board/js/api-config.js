// API Configuration Helper
// Automatically detects the environment and sets the correct API base URL
// Works for both local development and production (Vercel)

(function() {
  'use strict';
  
  // Get API base URL based on current environment
  function getApiBase() {
    // In browser environment, use current origin (works for both local and production)
    if (typeof window !== 'undefined') {
      // Use relative URLs - this works for both localhost and production domain
      return window.location.origin;
    }
    // Fallback for server-side (shouldn't happen in frontend)
    return 'http://localhost:3001';
  }
  
  // Set global API_BASE constant
  const API_BASE = getApiBase();
  
  // Make it available globally
  if (typeof window !== 'undefined') {
    window.API_BASE = API_BASE;
    // Also create a helper function
    window.getApiBase = getApiBase;
  }
  
  // Export for module systems (if needed)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { API_BASE, getApiBase };
  }
})();

