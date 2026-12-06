// Helpers shared by the app pages.
(function () {
  'use strict';

  async function api(method, url, body) {
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (method !== 'GET') { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body || {}); }
    const r = await fetch(url, opts);
    let data = null;
    try { data = await r.json(); } catch (e) { /* empty or non-JSON body */ }
    if (r.status === 401 && !url.startsWith('/api/login') && !url.startsWith('/api/register')) {
      location.href = '/login.html';
      throw new Error('Please sign in');
    }
    if (!r.ok) {
      const err = new Error((data && data.error) || r.statusText);
      err.details = data && data.details;
      err.status = r.status;
      throw err;
    }
    return data;
  }

  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Fills the header's account area and wires sign-out.
  async function header(expectRole) {
    const me = await api('GET', '/api/me');
    if (expectRole && me.role !== expectRole) { location.href = '/'; throw new Error('wrong page'); }
    const who = document.getElementById('who');
    if (who) {
      who.innerHTML = `<span>${window.CLRender.esc(me.name)}</span><button class="btn btn-sm" type="button" id="logout">Sign out</button>`;
      document.getElementById('logout').addEventListener('click', async () => { await api('POST', '/api/logout'); location.href = '/login.html'; });
    }
    return me;
  }

  const pct = x => x == null ? 'n/a' : Math.round(x * 100) + '%';

  window.CL = { api, toast, download, header, pct };
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* not supported here */ });
