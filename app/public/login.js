(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  let mode = 'in';

  function setMode(m) {
    mode = m;
    $('#tab-in').setAttribute('aria-selected', String(m === 'in'));
    $('#tab-up').setAttribute('aria-selected', String(m === 'up'));
    $('#up-only').hidden = $('#code-wrap').hidden = $('#pw-hint').hidden = m === 'in';
    $('#password').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    $('#go').textContent = m === 'in' ? 'Sign in' : 'Create account';
    $('#err').textContent = '';
  }
  $('#tab-in').addEventListener('click', () => setMode('in'));
  $('#tab-up').addEventListener('click', () => setMode('up'));
  if (new URLSearchParams(location.search).has('code')) {
    setMode('up');
    $('#code').value = new URLSearchParams(location.search).get('code');
  }

  $('#form').addEventListener('submit', async e => {
    e.preventDefault();
    $('#go').disabled = true; $('#err').textContent = '';
    const body = { email: $('#email').value, password: $('#password').value };
    if (mode === 'up') Object.assign(body, { name: $('#name').value, code: $('#code').value });
    try {
      await CL.api('POST', mode === 'in' ? '/api/login' : '/api/register', body);
      location.href = '/';
    } catch (err) {
      $('#err').textContent = err.message;
      $('#go').disabled = false;
    }
  });

  // Already signed in: go straight to the right page.
  fetch('/api/me', { credentials: 'same-origin' }).then(r => { if (r.ok) location.href = '/'; });
})();
