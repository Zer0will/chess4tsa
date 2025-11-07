// Shared utilities for users and leaderboard across pages (payment removed)
// Shared utilities for users and leaderboard across pages (no dummy data, server-backed)
(function(){
  const STORAGE = {
    currentUser: 'currentUser',
    difficulty: 'difficulty',
    pointsConfig: 'pointsConfig'
  };
  function setCurrentUser(username){ localStorage.setItem(STORAGE.currentUser, username || ''); }
  function getCurrentUsername(){ return localStorage.getItem(STORAGE.currentUser) || ''; }

  async function updateLeaderboardList(listEl){
    if(!listEl) return;
    listEl.innerHTML = '';
    try {
      // Use dynamic API base URL (works for both local and production)
      const API_BASE = window.API_BASE || window.location.origin;
      const resp = await fetch(`${API_BASE}/api/users/top?limit=10`);
      const data = await resp.json().catch(() => ({ ok:false }));
      const users = (resp.ok && data.ok && Array.isArray(data.users)) ? data.users : [];
      if (!users.length) {
        const li = document.createElement('li');
        li.textContent = 'No leaderboard data available.';
        li.style.color = '#583101';
        li.style.fontWeight = '800';
        listEl.appendChild(li);
        return;
      }
      users.forEach((u,i) => {
        const li = document.createElement('li');
        li.textContent = `${i+1}. ${u.username} — ${Number(u.points||0)} pts`;
        li.style.color = '#583101';
        li.style.fontWeight = '800';
        listEl.appendChild(li);
      });
    } catch {
      const li = document.createElement('li');
      li.textContent = 'Failed to load leaderboard.';
      li.style.color = '#583101';
      li.style.fontWeight = '800';
      listEl.appendChild(li);
    }
  }

  function getPointsForCurrent(){ return 0; }
  function getDifficulty(){ const d = localStorage.getItem(STORAGE.difficulty) || 'beginner'; return d; }
  function setDifficulty(level){ localStorage.setItem(STORAGE.difficulty, level || 'beginner'); }
  function getDefaultPointsMap(){
    return {
      beginner: { win:5, draw:2, loss:0 },
      intermediate: { win:10, draw:5, loss:0 },
      expert: { win:15, draw:7, loss:0 },
      master: { win:25, draw:10, loss:0 }
    };
  }
  function sanitizePointsMap(map){
    const def = getDefaultPointsMap();
    const out = { beginner:{}, intermediate:{}, expert:{}, master:{} };
    const levels = Object.keys(out);
    const fields = ['win','draw','loss'];
    levels.forEach(l => {
      fields.forEach(f => {
        const v = map && map[l] && typeof map[l][f] !== 'undefined' ? Number(map[l][f]) : def[l][f];
        out[l][f] = Number.isFinite(v) && v >= 0 ? Math.floor(v) : def[l][f];
      });
    });
    return out;
  }
  function getPointsMap(){
    try {
      const raw = localStorage.getItem(STORAGE.pointsConfig);
      if (!raw) return getDefaultPointsMap();
      const parsed = JSON.parse(raw);
      return sanitizePointsMap(parsed);
    } catch { return getDefaultPointsMap(); }
  }
  function setPointsMap(map){
    const clean = sanitizePointsMap(map || {});
    localStorage.setItem(STORAGE.pointsConfig, JSON.stringify(clean));
    return clean;
  }
  function getDifficultyPoints(){
    const map = getPointsMap();
    const d = getDifficulty();
    return map[d] || map.intermediate;
  }
  function logout(){ try{ localStorage.removeItem(STORAGE.currentUser); }catch{} }

  window.App = {
    STORAGE,
    setCurrentUser,
    getCurrentUsername,
    updateLeaderboardList,
    getPointsForCurrent,
    getDifficulty,
    setDifficulty,
    getDifficultyPoints,
    getPointsMap,
    setPointsMap,
    logout
  };
})();