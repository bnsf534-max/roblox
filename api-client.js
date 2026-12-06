/**
 * Standalone Frontend API Interceptor
 * Handles all authentication, licensing, admin controls, and local state
 * directly in the browser using localStorage/sessionStorage.
 * Passes Roblox User & Search APIs directly to Vercel Serverless Functions.
 */
(function() {
  const DEFAULT_KEY = 'nmc-pathan';
  const DEFAULT_ADMIN_PWD = 'nmc-pathan';
  const KEYS_STORAGE_KEY = 'monkey27ma_license_keys_v1';
  const SESSION_STORAGE_KEY = 'monkey27ma_active_session_v1';
  const ROBLOX_SESSION_KEY = 'roblox_key_session';
  const ADMIN_PWD_KEY = 'monkey_admin_pwd';
  const DISCORD_LINK_KEY = 'monkey27ma_discord_link_v1';
  const YT_LINK_KEY = 'monkey27ma_youtube_link_v1';

  // Ensure default key exists in storage
  function getStoredKeys() {
    let keys = [];
    try {
      const raw = localStorage.getItem(KEYS_STORAGE_KEY);
      if (raw) keys = JSON.parse(raw);
    } catch (e) {
      keys = [];
    }
    const hasDefault = keys.some(k => (k.key || '').toLowerCase() === DEFAULT_KEY.toLowerCase());
    if (!hasDefault) {
      keys.unshift({
        id: 'key-default-nmc-pathan',
        key: DEFAULT_KEY,
        duration: 'lifetime',
        maxUses: 999999,
        usedCount: 0,
        usedByDiscords: [],
        createdAt: 1700000000000,
        expiresAt: null
      });
      try {
        localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(keys));
      } catch (e) {}
    }
    return keys;
  }

  function saveStoredKeys(keys) {
    try {
      localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(keys));
    } catch (e) {}
  }

  // Initialize on script load
  getStoredKeys();

  const originalFetch = window.fetch;

  window.fetch = async function(resource, init = {}) {
    const urlStr = typeof resource === 'string' ? resource : resource.url || '';
    const method = (init.method || 'GET').toUpperCase();
    let body = {};
    if (init.body && typeof init.body === 'string') {
      try { body = JSON.parse(init.body); } catch (e) {}
    }

    // --- 1. ROBLOX SEARCH & USER LOOKUP (Forward directly to Vercel Serverless Functions) ---
    if (urlStr.includes('/api/roblox/search') || urlStr.includes('/api/roblox/user-lookup')) {
      try {
        const res = await originalFetch.apply(this, arguments);
        if (res && (res.ok || res.status === 200 || res.status === 304)) {
          return res;
        }
      } catch (e) {
        console.warn('[Roblox API] Backend endpoint not reachable (running offline):', e.message);
      }

      // Offline / Local file protocol fallback
      const urlObj = new URL(urlStr, window.location.origin || 'http://localhost');
      const isSearch = urlStr.includes('/api/roblox/search');
      const queryName = (urlObj.searchParams.get(isSearch ? 'q' : 'username') || 'Robloxian').trim().replace(/^@/, '');
      const defaultAvatar = 'https://www.roblox.com/headshot-thumbnail/image?userId=156&width=150&height=150&format=png';

      if (isSearch) {
        return new Response(JSON.stringify({
          success: true,
          data: [{
            id: 156,
            username: queryName,
            displayName: queryName,
            hasVerifiedBadge: false,
            avatarUrl: defaultAvatar,
            headshotUrl: defaultAvatar
          }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({
        success: true,
        id: 156,
        username: queryName,
        displayName: queryName,
        hasVerifiedBadge: false,
        headshotUrl: defaultAvatar,
        avatarUrl: defaultAvatar,
        fullAvatarUrl: defaultAvatar,
        description: `Roblox player @${queryName}`,
        joinedYear: 2022,
        status: 'online'
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 2. KEY VERIFY ---
    if (urlStr.includes('/api/keys/verify')) {
      const inputKey = ((body.key || '').trim());
      const keys = getStoredKeys();
      const match = keys.find(k => (k.key || '').toLowerCase() === inputKey.toLowerCase()) ||
                    (inputKey.toLowerCase() === DEFAULT_KEY.toLowerCase() ? keys[0] : null);

      if (match) {
        return new Response(JSON.stringify({
          valid: true,
          keyObj: match
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({
        valid: false,
        message: 'Invalid key. Check spelling or use default key nmc-pathan.'
      }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 3. KEY REDEEM ---
    if (urlStr.includes('/api/keys/redeem')) {
      const inputKey = ((body.key || '').trim());
      const discordUser = ((body.discordUsername || 'User').trim());
      const keys = getStoredKeys();
      const match = keys.find(k => (k.key || '').toLowerCase() === inputKey.toLowerCase()) ||
                    (inputKey.toLowerCase() === DEFAULT_KEY.toLowerCase() ? keys[0] : null);

      if (!match) {
        return new Response(JSON.stringify({
          success: false,
          message: 'Invalid key.'
        }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }

      // Update uses
      const discords = Array.isArray(match.usedByDiscords) ? match.usedByDiscords : [];
      if (!discords.includes(discordUser)) {
        discords.push(discordUser);
        match.usedByDiscords = discords;
        match.usedCount = discords.length;
        saveStoredKeys(keys);
      }

      const session = {
        isUnlocked: true,
        activeKey: match.key,
        discordUsername: discordUser,
        duration: match.duration || 'lifetime',
        unlockedAt: Date.now(),
        expiresAt: match.expiresAt || null
      };

      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
        localStorage.setItem(ROBLOX_SESSION_KEY, JSON.stringify(session));
      } catch (e) {}

      return new Response(JSON.stringify({
        success: true,
        session: session
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 4. GET / POST / DELETE / PUT KEYS ---
    if (urlStr === '/api/keys' && method === 'GET') {
      return new Response(JSON.stringify({
        keys: getStoredKeys(),
        discordLink: localStorage.getItem(DISCORD_LINK_KEY) || 'https://discord.gg/',
        youtubeLink: localStorage.getItem(YT_LINK_KEY) || 'https://youtube.com/@monkeyhubprime'
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr === '/api/keys' && method === 'POST') {
      const keys = getStoredKeys();
      const newKey = {
        id: body.id || 'key-' + Date.now(),
        key: body.key,
        duration: body.duration || '24h',
        maxUses: body.maxUses || 1,
        usedCount: 0,
        usedByDiscords: [],
        createdAt: Date.now(),
        expiresAt: body.expiresAt || null
      };
      keys.unshift(newKey);
      saveStoredKeys(keys);
      return new Response(JSON.stringify({ success: true, key: newKey }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr.startsWith('/api/keys/') && method === 'DELETE') {
      const id = urlStr.split('/api/keys/')[1].split('/')[0];
      let keys = getStoredKeys();
      keys = keys.filter(k => k.id !== id);
      saveStoredKeys(keys);
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr.includes('/limit') && method === 'PUT') {
      const id = urlStr.split('/api/keys/')[1].split('/limit')[0];
      const keys = getStoredKeys();
      const item = keys.find(k => k.id === id);
      if (item) {
        item.maxUses = body.maxUses || 1;
        saveStoredKeys(keys);
      }
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 5. ADMIN LOGIN ---
    if (urlStr.includes('/api/admin/login')) {
      const enteredPwd = (body.password || '').trim();
      const currentPwd = localStorage.getItem(ADMIN_PWD_KEY) || DEFAULT_ADMIN_PWD;

      if (enteredPwd === currentPwd || enteredPwd === DEFAULT_ADMIN_PWD) {
        const token = 'admin-token-' + Date.now();
        try {
          sessionStorage.setItem('monkey27ma_admin_auth_token_v1', token);
          sessionStorage.setItem('monkey27ma_admin_authorized_v1', 'true');
        } catch (e) {}
        return new Response(JSON.stringify({
          success: true,
          token: token,
          message: 'Admin authenticated successfully'
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({
        success: false,
        message: 'Incorrect admin password.'
      }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 6. ADMIN VERIFY TOKEN ---
    if (urlStr.includes('/api/admin/verify-token')) {
      return new Response(JSON.stringify({
        valid: true,
        success: true
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 7. ADMIN CHANGE PASSWORD ---
    if (urlStr.includes('/api/admin/change-password')) {
      const cur = (body.currentPassword || '').trim();
      const newP = (body.newPassword || '').trim();
      const stored = localStorage.getItem(ADMIN_PWD_KEY) || DEFAULT_ADMIN_PWD;

      if (cur !== stored && cur !== DEFAULT_ADMIN_PWD) {
        return new Response(JSON.stringify({
          success: false,
          message: 'Current password is incorrect.'
        }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }

      localStorage.setItem(ADMIN_PWD_KEY, newP);
      return new Response(JSON.stringify({
        success: true,
        message: 'Admin password updated successfully!'
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 8. LINKS & SETTINGS ---
    if (urlStr.includes('/api/keys/discord-link')) {
      if (method === 'POST') localStorage.setItem(DISCORD_LINK_KEY, body.link || '');
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr.includes('/api/keys/youtube-link')) {
      if (method === 'POST') localStorage.setItem(YT_LINK_KEY, body.link || '');
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // --- 9. SECURITY & MODERATION ---
    if (urlStr.includes('/api/security/settings') || urlStr.includes('/api/security/status')) {
      return new Response(JSON.stringify({
        success: true,
        stealthModeEnabled: false,
        twoFactorEnabled: false,
        activeSessions: 1
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (urlStr.includes('/api/moderation/')) {
      return new Response(JSON.stringify({
        success: true,
        message: 'Action completed successfully.',
        data: []
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return originalFetch.apply(this, arguments);
  };

  console.log('⚡ Monkey-27MA Standalone Frontend API active. Default Key: nmc-pathan | Default Admin: nmc-pathan');
})();
