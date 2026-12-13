(function () {
  'use strict';

  const setupPanel = document.getElementById('pin-setup-panel');
  const loginPanel = document.getElementById('pin-login-panel');
  const listPanel = document.getElementById('list-panel');
  const setupForm = document.getElementById('pin-setup-form');
  const setupInput = document.getElementById('setup-pin-input');
  const setupError = document.getElementById('setup-error');
  const loginForm = document.getElementById('pin-login-form');
  const loginInput = document.getElementById('login-pin-input');
  const loginError = document.getElementById('login-error');
  const countHeading = document.getElementById('cards-count-heading');
  const tbody = document.getElementById('cards-tbody');
  const emptyState = document.getElementById('empty-state');
  const deleteAllBtn = document.getElementById('delete-all-btn');
  const refreshBtn = document.getElementById('refresh-list-btn');
  const lockBtn = document.getElementById('lock-btn');
  const feedbackEl = document.getElementById('manage-feedback');
  const listError = document.getElementById('list-error');

  let activePin = '';

  function setError(el, msg) {
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.hidden = true;
      return;
    }
    el.textContent = msg;
    el.hidden = false;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  async function callManage(payload) {
    const res = await fetch('/api/manage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  function renderRows(cards) {
    tbody.innerHTML = '';
    const list = Array.isArray(cards) ? cards : [];
    countHeading.textContent = `${list.length} ${list.length === 1 ? 'Card' : 'Cards'}`;
    deleteAllBtn.disabled = list.length === 0;
    emptyState.hidden = list.length > 0;

    list.forEach((item) => {
      const tr = document.createElement('tr');

      const tdName = document.createElement('td');
      const strong = document.createElement('strong');
      strong.textContent = item.recipientName || 'Htet Su Yi (Sayichu)';
      tdName.appendChild(strong);

      const tdCreated = document.createElement('td');
      tdCreated.textContent = formatDate(item.createdAt);

      const tdExpires = document.createElement('td');
      tdExpires.textContent = formatDate(item.expiresAt);

      const tdStatus = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = item.expired ? 'mgr-badge mgr-badge-expired' : 'mgr-badge mgr-badge-active';
      badge.textContent = item.expired ? 'Expired' : 'Active';
      tdStatus.appendChild(badge);

      const tdAct = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mgr-btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        if (!window.confirm(`Delete birthday card for "${item.recipientName}" permanently?`)) return;
        delBtn.disabled = true;
        delBtn.textContent = 'Deleting...';
        setError(listError, '');
        const res = await callManage({ action: 'delete', pin: activePin, cardId: item.cardId });
        if (!res.ok) {
          setError(listError, res.data.error || 'Could not delete card.');
          delBtn.disabled = false;
          delBtn.textContent = 'Delete';
          return;
        }
        feedbackEl.textContent = 'Card and all uploaded media deleted.';
        await loadCards();
      });
      tdAct.appendChild(delBtn);

      tr.appendChild(tdName);
      tr.appendChild(tdCreated);
      tr.appendChild(tdExpires);
      tr.appendChild(tdStatus);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  async function loadCards() {
    setError(listError, '');
    const res = await callManage({ action: 'list', pin: activePin });
    if (!res.ok) {
      if (res.status === 401 || res.status === 429) {
        activePin = '';
        listPanel.hidden = true;
        loginPanel.hidden = false;
        setError(loginError, res.data.error || 'Invalid Admin PIN.');
        return false;
      }
      setError(listError, res.data.error || 'Could not load cards.');
      return false;
    }
    setupPanel.hidden = true;
    loginPanel.hidden = true;
    listPanel.hidden = false;
    renderRows(res.data.cards);
    return true;
  }

  async function init() {
    try {
      const res = await fetch('/api/manage?action=status');
      const data = await res.json();
      if (data && data.configured) {
        loginPanel.hidden = false;
      } else {
        setupPanel.hidden = false;
      }
    } catch {
      loginPanel.hidden = false;
      setError(loginError, 'Could not connect to server.');
    }
  }

  if (setupForm) {
    setupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setError(setupError, '');
      const pin = setupInput.value.trim();
      const res = await callManage({ action: 'setup', pin });
      if (!res.ok) {
        setError(setupError, res.data.error || 'Could not save PIN.');
        return;
      }
      activePin = pin;
      setupInput.value = '';
      feedbackEl.textContent = 'Admin PIN saved.';
      await loadCards();
    });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setError(loginError, '');
      activePin = loginInput.value.trim();
      loginInput.value = '';
      feedbackEl.textContent = '';
      await loadCards();
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      feedbackEl.textContent = '';
      loadCards();
    });
  }

  if (deleteAllBtn) {
    deleteAllBtn.addEventListener('click', async () => {
      if (!window.confirm('Delete ALL saved birthday cards and their uploaded photos/songs permanently?')) return;
      deleteAllBtn.disabled = true;
      setError(listError, '');
      const res = await callManage({ action: 'delete-all', pin: activePin });
      if (!res.ok) {
        setError(listError, res.data.error || 'Could not delete cards.');
        deleteAllBtn.disabled = false;
        return;
      }
      feedbackEl.textContent = `Deleted ${res.data.deleted || 0} card(s) and all uploaded media.`;
      await loadCards();
    });
  }

  if (lockBtn) {
    lockBtn.addEventListener('click', () => {
      activePin = '';
      tbody.innerHTML = '';
      feedbackEl.textContent = '';
      listPanel.hidden = true;
      loginPanel.hidden = false;
    });
  }

  init();
})();
