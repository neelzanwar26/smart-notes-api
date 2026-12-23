'use strict';

const TOKEN_STORAGE_KEY = 'smart_notes_token';
const THEME_STORAGE_KEY = 'smart_notes_theme';

const state = {
  token: localStorage.getItem(TOKEN_STORAGE_KEY) || '',
  user: null,
  authMode: 'login',
  notes: [],
  meta: { page: 1, limit: 10, total: 0 },
  filters: { search: '', tag: '', page: 1, limit: 10 },
  selectedNoteId: null,
  isCreatingNew: false,
  editorTags: [],
  currentSummary: null,
  isDirty: false,
  searchTimer: null,
  pendingDeleteId: null,
};

const els = {
  authView: document.getElementById('auth-view'),
  appView: document.getElementById('app-view'),
  tabLogin: document.getElementById('tab-login'),
  tabRegister: document.getElementById('tab-register'),
  authForm: document.getElementById('auth-form'),
  authEmail: document.getElementById('auth-email'),
  authPassword: document.getElementById('auth-password'),
  authEmailError: document.getElementById('auth-email-error'),
  authPasswordError: document.getElementById('auth-password-error'),
  authError: document.getElementById('auth-error'),
  authSubmit: document.getElementById('auth-submit'),
  togglePassword: document.getElementById('toggle-password'),
  authHealth: document.getElementById('auth-health'),
  appHealth: document.getElementById('app-health'),
  userEmail: document.getElementById('user-email'),
  newNoteBtn: document.getElementById('new-note-btn'),
  emptyNewBtn: document.getElementById('empty-new-btn'),
  themeToggle: document.getElementById('theme-toggle'),
  logoutBtn: document.getElementById('logout-btn'),
  searchInput: document.getElementById('search-input'),
  clearSearchBtn: document.getElementById('clear-search-btn'),
  tagFilterInput: document.getElementById('tag-filter-input'),
  limitSelect: document.getElementById('limit-select'),
  activeFilterBar: document.getElementById('active-filter-bar'),
  activeFilterLabel: document.getElementById('active-filter-label'),
  clearFiltersBtn: document.getElementById('clear-filters-btn'),
  quickTags: document.getElementById('quick-tags'),
  notesList: document.getElementById('notes-list'),
  prevPageBtn: document.getElementById('prev-page-btn'),
  nextPageBtn: document.getElementById('next-page-btn'),
  pageInfo: document.getElementById('page-info'),
  editorEmpty: document.getElementById('editor-empty'),
  noteForm: document.getElementById('note-form'),
  editorModeBadge: document.getElementById('editor-mode-badge'),
  editorDirty: document.getElementById('editor-dirty'),
  editorTimestamps: document.getElementById('editor-timestamps'),
  editorError: document.getElementById('editor-error'),
  summarizeBtn: document.getElementById('summarize-btn'),
  deleteBtn: document.getElementById('delete-btn'),
  saveBtn: document.getElementById('save-btn'),
  noteTitle: document.getElementById('note-title'),
  noteTagsList: document.getElementById('note-tags-list'),
  tagAddInput: document.getElementById('tag-add-input'),
  summaryCard: document.getElementById('summary-card'),
  summaryText: document.getElementById('summary-text'),
  noteContent: document.getElementById('note-content'),
  titleCounter: document.getElementById('title-counter'),
  contentCounter: document.getElementById('content-counter'),
  deleteModal: document.getElementById('delete-modal'),
  deleteModalDesc: document.getElementById('delete-modal-desc'),
  cancelDeleteBtn: document.getElementById('cancel-delete-btn'),
  confirmDeleteBtn: document.getElementById('confirm-delete-btn'),
  toastContainer: document.getElementById('toast-container'),
};

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3600);
}

function formatDate(isoString) {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function countWords(text) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.body.classList.toggle('dark', isDark);
  els.themeToggle.textContent = isDark ? 'Light' : 'Dark';
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) {
    return { status: 204, data: null };
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const err = new Error(payload?.error?.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = payload?.error?.code || 'REQUEST_ERROR';
    err.details = payload?.error?.details || [];
    throw err;
  }

  return { status: response.status, ...payload };
}

function setHealthBadge(el, status, text) {
  el.className = `status-pill ${status === 'up' ? 'status-up' : 'status-down'}`;
  el.textContent = '';
  const dot = document.createElement('span');
  dot.className = 'status-dot';
  const label = document.createElement('span');
  label.textContent = text;
  el.append(dot, label);
}

async function checkHealth() {
  try {
    await apiFetch('/health');
    setHealthBadge(els.authHealth, 'up', 'Database connected');
    setHealthBadge(els.appHealth, 'up', 'DB connected');
  } catch {
    setHealthBadge(els.authHealth, 'down', 'Database offline');
    setHealthBadge(els.appHealth, 'down', 'DB offline');
  }
}

function clearAuthErrors() {
  els.authError.hidden = true;
  els.authError.textContent = '';
  els.authEmailError.hidden = true;
  els.authEmailError.textContent = '';
  els.authPasswordError.hidden = true;
  els.authPasswordError.textContent = '';
}

function setAuthMode(mode) {
  state.authMode = mode;
  clearAuthErrors();
  const isLogin = mode === 'login';
  els.tabLogin.classList.toggle('active', isLogin);
  els.tabRegister.classList.toggle('active', !isLogin);
  els.tabLogin.setAttribute('aria-selected', String(isLogin));
  els.tabRegister.setAttribute('aria-selected', String(!isLogin));
  els.authSubmit.textContent = isLogin ? 'Log in' : 'Create account';
  els.authPassword.autocomplete = isLogin ? 'current-password' : 'new-password';
}

function showAuthView() {
  els.appView.hidden = true;
  els.authView.hidden = false;
  checkHealth();
}

function showAppView() {
  els.authView.hidden = true;
  els.appView.hidden = false;
  els.userEmail.textContent = state.user?.email || '';
  checkHealth();
}

function logout(message) {
  state.token = '';
  state.user = null;
  state.notes = [];
  state.selectedNoteId = null;
  state.isCreatingNew = false;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  showAuthView();
  if (message) {
    showToast(message, 'info');
  }
}

function handleAuthError(err) {
  clearAuthErrors();
  if (err.code === 'VALIDATION_ERROR' && err.details.length > 0) {
    for (const detail of err.details) {
      if (detail.field === 'email') {
        els.authEmailError.textContent = detail.message;
        els.authEmailError.hidden = false;
      } else if (detail.field === 'password') {
        els.authPasswordError.textContent = detail.message;
        els.authPasswordError.hidden = false;
      } else {
        els.authError.textContent = detail.message;
        els.authError.hidden = false;
      }
    }
    return;
  }

  els.authError.textContent = err.message;
  els.authError.hidden = false;
}

async function submitAuth(event) {
  event.preventDefault();
  clearAuthErrors();

  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;
  els.authSubmit.disabled = true;

  try {
    if (state.authMode === 'register') {
      await apiFetch('/api/v1/auth/register', {
        method: 'POST',
        body: { email, password },
      });
      showToast('Account created! Logging you in…', 'success');
    }

    const loginRes = await apiFetch('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    });

    state.token = loginRes.data.token;
    localStorage.setItem(TOKEN_STORAGE_KEY, state.token);
    els.authPassword.value = '';
    await bootstrapAuthenticatedApp();
  } catch (err) {
    handleAuthError(err);
  } finally {
    els.authSubmit.disabled = false;
  }
}

async function bootstrapAuthenticatedApp() {
  const meRes = await apiFetch('/api/v1/auth/me');
  state.user = meRes.data;
  showAppView();
  await loadNotes();
  if (state.notes.length > 0 && !state.selectedNoteId && !state.isCreatingNew) {
    selectNote(state.notes[0].id);
  } else if (state.notes.length === 0) {
    showEmptyEditor();
  }
}

function buildListQuery() {
  const params = new URLSearchParams();
  params.set('page', String(state.filters.page));
  params.set('limit', String(state.filters.limit));
  if (state.filters.search) {
    params.set('search', state.filters.search);
  }
  if (state.filters.tag) {
    params.set('tag', state.filters.tag);
  }
  return params.toString();
}

async function loadNotes() {
  try {
    const res = await apiFetch(`/api/v1/notes?${buildListQuery()}`);
    state.notes = res.data;
    state.meta = res.meta;
    renderFilterBar();
    renderQuickTags();
    renderNotesList();
    renderPagination();
  } catch (err) {
    if (err.status === 401) {
      logout('Session expired. Please log in again.');
      return;
    }
    showToast(err.message, 'error');
  }
}

function renderFilterBar() {
  const parts = [];
  if (state.filters.search) {
    parts.push(`Search: "${state.filters.search}"`);
  }
  if (state.filters.tag) {
    parts.push(`Tag: #${state.filters.tag}`);
  }
  els.clearSearchBtn.hidden = !state.filters.search;
  if (parts.length > 0) {
    els.activeFilterLabel.textContent = parts.join(' · ');
    els.activeFilterBar.hidden = false;
  } else {
    els.activeFilterBar.hidden = true;
  }
}

function renderQuickTags() {
  const tagSet = new Set();
  for (const note of state.notes) {
    for (const tag of note.tags || []) {
      tagSet.add(tag);
    }
  }
  const tags = [...tagSet].sort();
  els.quickTags.textContent = '';
  for (const tag of tags) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tag-pill tag-pill-btn${state.filters.tag === tag ? ' active' : ''}`;
    btn.textContent = `#${tag}`;
    btn.addEventListener('click', () => {
      state.filters.tag = state.filters.tag === tag ? '' : tag;
      els.tagFilterInput.value = state.filters.tag;
      state.filters.page = 1;
      loadNotes();
    });
    els.quickTags.appendChild(btn);
  }
}

function renderNotesList() {
  els.notesList.textContent = '';

  if (state.notes.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'list-empty';
    empty.textContent = state.filters.search || state.filters.tag
      ? 'No notes match your filters.'
      : 'No notes yet. Click "+ New note" to get started.';
    els.notesList.appendChild(empty);
    return;
  }

  for (const note of state.notes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.role = 'listitem';
    button.className = `note-item${note.id === state.selectedNoteId && !state.isCreatingNew ? ' active' : ''}`;

    const top = document.createElement('div');
    top.className = 'note-item-top';

    const title = document.createElement('span');
    title.className = 'note-item-title';
    title.textContent = note.title;
    top.appendChild(title);

    if (note.summary) {
      const badge = document.createElement('span');
      badge.className = 'ai-badge';
      badge.textContent = 'AI';
      top.appendChild(badge);
    }

    const snippet = document.createElement('p');
    snippet.className = 'note-item-snippet';
    snippet.textContent = note.content || 'No content yet';

    const footer = document.createElement('div');
    footer.className = 'note-item-footer';

    const tagsWrap = document.createElement('div');
    tagsWrap.className = 'note-item-tags';
    for (const tag of (note.tags || []).slice(0, 3)) {
      const pill = document.createElement('span');
      pill.className = 'tag-pill';
      pill.textContent = `#${tag}`;
      tagsWrap.appendChild(pill);
    }

    const date = document.createElement('span');
    date.className = 'note-item-date';
    date.textContent = formatDate(note.updated_at);

    footer.append(tagsWrap, date);
    button.append(top, snippet, footer);
    button.addEventListener('click', () => selectNote(note.id));
    els.notesList.appendChild(button);
  }
}

function renderPagination() {
  const { page, limit, total } = state.meta;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  els.pageInfo.textContent = `Page ${page} of ${totalPages} · ${total} total`;
  els.prevPageBtn.disabled = page <= 1;
  els.nextPageBtn.disabled = page >= totalPages;
}

function setDirty(dirty) {
  state.isDirty = dirty;
  els.editorDirty.hidden = !dirty;
}

function updateCounters() {
  const titleLen = els.noteTitle.value.length;
  const contentVal = els.noteContent.value;
  els.titleCounter.textContent = `${titleLen} / 200 title`;
  els.contentCounter.textContent = `${countWords(contentVal)} words · ${contentVal.length.toLocaleString()} / 50,000 chars`;
}

function renderEditorTags() {
  els.noteTagsList.textContent = '';
  for (const tag of state.editorTags) {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';

    const label = document.createElement('span');
    label.textContent = `#${tag}`;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'tag-remove';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', `Remove tag ${tag}`);
    removeBtn.addEventListener('click', () => {
      state.editorTags = state.editorTags.filter((item) => item !== tag);
      renderEditorTags();
      setDirty(true);
    });

    pill.append(label, removeBtn);
    els.noteTagsList.appendChild(pill);
  }
}

function renderSummary(summary) {
  state.currentSummary = summary || null;
  if (summary) {
    els.summaryText.textContent = summary;
    els.summaryCard.hidden = false;
  } else {
    els.summaryText.textContent = '';
    els.summaryCard.hidden = true;
  }
}

function clearEditorError() {
  els.editorError.hidden = true;
  els.editorError.textContent = '';
}

function showEditorError(err) {
  const detailText = err.details?.length
    ? ` (${err.details.map((d) => `${d.field}: ${d.message}`).join('; ')})`
    : '';
  els.editorError.textContent = `${err.message}${detailText}`;
  els.editorError.hidden = false;
}

function showEmptyEditor() {
  state.selectedNoteId = null;
  state.isCreatingNew = false;
  els.noteForm.hidden = true;
  els.editorEmpty.hidden = false;
  renderNotesList();
}

function openNewNoteEditor() {
  state.selectedNoteId = null;
  state.isCreatingNew = true;
  state.editorTags = [];
  clearEditorError();
  els.editorEmpty.hidden = true;
  els.noteForm.hidden = false;
  els.editorModeBadge.textContent = 'New note';
  els.editorTimestamps.textContent = '';
  els.noteTitle.value = '';
  els.noteContent.value = '';
  els.tagAddInput.value = '';
  els.deleteBtn.hidden = true;
  els.summarizeBtn.disabled = true;
  els.saveBtn.textContent = 'Create note';
  renderEditorTags();
  renderSummary(null);
  updateCounters();
  setDirty(false);
  renderNotesList();
  els.noteTitle.focus();
}

function populateEditor(note) {
  state.selectedNoteId = note.id;
  state.isCreatingNew = false;
  state.editorTags = [...(note.tags || [])];
  clearEditorError();
  els.editorEmpty.hidden = true;
  els.noteForm.hidden = false;
  els.editorModeBadge.textContent = `Note #${note.id}`;
  els.editorTimestamps.textContent = `Updated ${formatDate(note.updated_at)}`;
  els.noteTitle.value = note.title;
  els.noteContent.value = note.content || '';
  els.tagAddInput.value = '';
  els.deleteBtn.hidden = false;
  els.summarizeBtn.disabled = false;
  els.saveBtn.textContent = 'Save changes';
  renderEditorTags();
  renderSummary(note.summary);
  updateCounters();
  setDirty(false);
  renderNotesList();
}

async function selectNote(noteId) {
  try {
    const res = await apiFetch(`/api/v1/notes/${noteId}`);
    populateEditor(res.data);
  } catch (err) {
    if (err.status === 401) {
      logout('Session expired. Please log in again.');
      return;
    }
    showToast(err.message, 'error');
  }
}

function addTagFromInput() {
  const raw = els.tagAddInput.value.trim().toLowerCase();
  if (!raw) {
    return;
  }
  const parts = raw.split(',').map((t) => t.trim()).filter(Boolean);
  let changed = false;
  for (const tag of parts) {
    if (state.editorTags.length >= 20) {
      showToast('A note can have at most 20 tags.', 'error');
      break;
    }
    if (tag.length > 50) {
      showToast('Each tag must be at most 50 characters.', 'error');
      continue;
    }
    if (!state.editorTags.includes(tag)) {
      state.editorTags.push(tag);
      changed = true;
    }
  }
  els.tagAddInput.value = '';
  if (changed) {
    renderEditorTags();
    setDirty(true);
  }
}

async function saveNote(event) {
  if (event) {
    event.preventDefault();
  }
  clearEditorError();
  addTagFromInput();

  const body = {
    title: els.noteTitle.value.trim(),
    content: els.noteContent.value,
    tags: state.editorTags,
  };

  els.saveBtn.disabled = true;

  try {
    if (state.isCreatingNew || !state.selectedNoteId) {
      const res = await apiFetch('/api/v1/notes', { method: 'POST', body });
      populateEditor(res.data);
      state.filters.page = 1;
      await loadNotes();
      showToast('Note created.', 'success');
    } else {
      const res = await apiFetch(`/api/v1/notes/${state.selectedNoteId}`, {
        method: 'PATCH',
        body,
      });
      populateEditor(res.data);
      await loadNotes();
      showToast('Changes saved.', 'success');
    }
  } catch (err) {
    if (err.status === 401) {
      logout('Session expired. Please log in again.');
      return;
    }
    showEditorError(err);
  } finally {
    els.saveBtn.disabled = false;
  }
}

async function summarizeCurrentNote() {
  if (!state.selectedNoteId || state.isCreatingNew) {
    return;
  }
  clearEditorError();

  // Save pending edits first so the summary always reflects the text on screen
  if (state.isDirty) {
    await saveNote();
    if (state.isDirty) {
      return;
    }
  }

  const originalLabel = els.summarizeBtn.textContent;
  els.summarizeBtn.disabled = true;
  els.summarizeBtn.textContent = 'Summarizing…';

  try {
    const res = await apiFetch(`/api/v1/notes/${state.selectedNoteId}/summarize`, {
      method: 'POST',
    });
    populateEditor(res.data);
    await loadNotes();
    showToast('Summary generated and saved.', 'success');
  } catch (err) {
    if (err.status === 401) {
      logout('Session expired. Please log in again.');
      return;
    }
    showEditorError(err);
  } finally {
    els.summarizeBtn.disabled = false;
    els.summarizeBtn.textContent = originalLabel;
  }
}

function openDeleteModal() {
  if (!state.selectedNoteId) {
    return;
  }
  state.pendingDeleteId = state.selectedNoteId;
  els.deleteModalDesc.textContent = `Delete "${els.noteTitle.value || 'this note'}" permanently from PostgreSQL?`;
  els.deleteModal.hidden = false;
  els.confirmDeleteBtn.focus();
}

function closeDeleteModal() {
  state.pendingDeleteId = null;
  els.deleteModal.hidden = true;
}

async function confirmDelete() {
  const noteId = state.pendingDeleteId;
  if (!noteId) {
    return;
  }
  els.confirmDeleteBtn.disabled = true;

  try {
    await apiFetch(`/api/v1/notes/${noteId}`, { method: 'DELETE' });
    closeDeleteModal();
    showToast('Note deleted.', 'success');

    if (state.notes.length === 1 && state.filters.page > 1) {
      state.filters.page -= 1;
    }
    await loadNotes();
    if (state.notes.length > 0) {
      await selectNote(state.notes[0].id);
    } else {
      showEmptyEditor();
    }
  } catch (err) {
    closeDeleteModal();
    showToast(err.message, 'error');
  } finally {
    els.confirmDeleteBtn.disabled = false;
  }
}

function wireEvents() {
  els.tabLogin.addEventListener('click', () => setAuthMode('login'));
  els.tabRegister.addEventListener('click', () => setAuthMode('register'));
  els.authForm.addEventListener('submit', submitAuth);

  els.togglePassword.addEventListener('click', () => {
    const isHidden = els.authPassword.type === 'password';
    els.authPassword.type = isHidden ? 'text' : 'password';
    els.togglePassword.textContent = isHidden ? 'Hide' : 'Show';
  });

  els.themeToggle.addEventListener('click', () => {
    applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
  });

  els.logoutBtn.addEventListener('click', () => logout('Logged out.'));
  els.newNoteBtn.addEventListener('click', openNewNoteEditor);
  els.emptyNewBtn.addEventListener('click', openNewNoteEditor);

  els.searchInput.addEventListener('input', () => {
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(() => {
      state.filters.search = els.searchInput.value.trim();
      state.filters.page = 1;
      loadNotes();
    }, 220);
  });

  els.clearSearchBtn.addEventListener('click', () => {
    els.searchInput.value = '';
    state.filters.search = '';
    state.filters.page = 1;
    loadNotes();
  });

  els.tagFilterInput.addEventListener('change', () => {
    state.filters.tag = els.tagFilterInput.value.trim().toLowerCase();
    state.filters.page = 1;
    loadNotes();
  });

  els.tagFilterInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      state.filters.tag = els.tagFilterInput.value.trim().toLowerCase();
      state.filters.page = 1;
      loadNotes();
    }
  });

  els.limitSelect.addEventListener('change', () => {
    state.filters.limit = Number(els.limitSelect.value);
    state.filters.page = 1;
    loadNotes();
  });

  els.clearFiltersBtn.addEventListener('click', () => {
    state.filters.search = '';
    state.filters.tag = '';
    state.filters.page = 1;
    els.searchInput.value = '';
    els.tagFilterInput.value = '';
    loadNotes();
  });

  els.prevPageBtn.addEventListener('click', () => {
    if (state.filters.page > 1) {
      state.filters.page -= 1;
      loadNotes();
    }
  });

  els.nextPageBtn.addEventListener('click', () => {
    const totalPages = Math.max(1, Math.ceil(state.meta.total / state.meta.limit));
    if (state.filters.page < totalPages) {
      state.filters.page += 1;
      loadNotes();
    }
  });

  els.noteForm.addEventListener('submit', saveNote);
  els.summarizeBtn.addEventListener('click', summarizeCurrentNote);
  els.deleteBtn.addEventListener('click', openDeleteModal);
  els.cancelDeleteBtn.addEventListener('click', closeDeleteModal);
  els.confirmDeleteBtn.addEventListener('click', confirmDelete);
  els.deleteModal.addEventListener('click', (event) => {
    if (event.target === els.deleteModal) {
      closeDeleteModal();
    }
  });

  els.noteTitle.addEventListener('input', () => {
    updateCounters();
    setDirty(true);
  });

  els.noteContent.addEventListener('input', () => {
    updateCounters();
    setDirty(true);
  });

  els.tagAddInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTagFromInput();
    } else if (event.key === 'Backspace' && els.tagAddInput.value === '' && state.editorTags.length > 0) {
      state.editorTags.pop();
      renderEditorTags();
      setDirty(true);
    }
  });

  els.tagAddInput.addEventListener('blur', addTagFromInput);

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      if (!els.noteForm.hidden) {
        event.preventDefault();
        saveNote();
      }
    } else if (event.key === 'Escape' && !els.deleteModal.hidden) {
      closeDeleteModal();
    }
  });
}

async function init() {
  applyTheme(localStorage.getItem(THEME_STORAGE_KEY) || 'light');
  wireEvents();

  if (!state.token) {
    showAuthView();
    return;
  }

  try {
    await bootstrapAuthenticatedApp();
  } catch {
    logout();
  }
}

init();
