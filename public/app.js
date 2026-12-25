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
  editorChecklist: [],
  editorImages: [],
  imageObjectUrls: new Map(),
  isPinned: false,
  noteColor: 'default',
  currentSummary: null,
  viewMode: 'write',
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
  pinBtn: document.getElementById('pin-btn'),
  colorDots: [...document.querySelectorAll('.color-dot')],
  summarizeBtn: document.getElementById('summarize-btn'),
  exportMenuBtn: document.getElementById('export-menu-btn'),
  exportMenu: document.getElementById('export-menu'),
  deleteBtn: document.getElementById('delete-btn'),
  saveBtn: document.getElementById('save-btn'),
  noteTitle: document.getElementById('note-title'),
  noteTagsList: document.getElementById('note-tags-list'),
  tagAddInput: document.getElementById('tag-add-input'),
  summaryCard: document.getElementById('summary-card'),
  summaryText: document.getElementById('summary-text'),
  mdButtons: [...document.querySelectorAll('.md-btn')],
  viewButtons: [...document.querySelectorAll('.view-btn')],
  contentStage: document.getElementById('content-stage'),
  noteContent: document.getElementById('note-content'),
  markdownPreview: document.getElementById('markdown-preview'),
  checklistStats: document.getElementById('checklist-stats'),
  checklistProgress: document.getElementById('checklist-progress'),
  checklistItems: document.getElementById('checklist-items'),
  checklistAddInput: document.getElementById('checklist-add-input'),
  checklistAddBtn: document.getElementById('checklist-add-btn'),
  imagesCount: document.getElementById('images-count'),
  importImageBtn: document.getElementById('import-image-btn'),
  imageFileInput: document.getElementById('image-file-input'),
  imageDropzone: document.getElementById('image-dropzone'),
  imagesGrid: document.getElementById('images-grid'),
  titleCounter: document.getElementById('title-counter'),
  contentCounter: document.getElementById('content-counter'),
  deleteModal: document.getElementById('delete-modal'),
  deleteModalDesc: document.getElementById('delete-modal-desc'),
  cancelDeleteBtn: document.getElementById('cancel-delete-btn'),
  confirmDeleteBtn: document.getElementById('confirm-delete-btn'),
  lightboxModal: document.getElementById('lightbox-modal'),
  lightboxCaption: document.getElementById('lightbox-caption'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxCloseBtn: document.getElementById('lightbox-close-btn'),
  toastContainer: document.getElementById('toast-container'),
};

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  window.setTimeout(() => toast.remove(), 3600);
}

function formatDate(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

function revokeImageUrls() {
  for (const url of state.imageObjectUrls.values()) {
    URL.revokeObjectURL(url);
  }
  state.imageObjectUrls.clear();
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const isFormData = options.body instanceof FormData;
  if (options.body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
    body: isFormData
      ? options.body
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });

  if (options.responseType === 'blob') {
    if (!response.ok) {
      let msg = `Request failed (${response.status})`;
      try {
        const errData = await response.json();
        msg = errData?.error?.message || msg;
      } catch {
        // Ignore parse failure on binary error response
      }
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }
    return {
      status: response.status,
      blob: await response.blob(),
      disposition: response.headers.get('Content-Disposition') || '',
    };
  }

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

/* Auth */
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
  revokeImageUrls();
  state.token = '';
  state.user = null;
  state.notes = [];
  state.selectedNoteId = null;
  state.isCreatingNew = false;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  showAuthView();
  if (message) showToast(message, 'info');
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
      await apiFetch('/api/v1/auth/register', { method: 'POST', body: { email, password } });
      showToast('Account created! Logging you in…', 'success');
    }
    const loginRes = await apiFetch('/api/v1/auth/login', { method: 'POST', body: { email, password } });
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
    await selectNote(state.notes[0].id);
  } else if (state.notes.length === 0) {
    showEmptyEditor();
  }
}

/* Safe DOM Markdown Renderer (zero raw innerHTML) */
function appendInlineMarkdown(container, text) {
  const tokenPattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = token.slice(2, -2);
      container.appendChild(strong);
    } else if (token.startsWith('*')) {
      const em = document.createElement('em');
      em.textContent = token.slice(1, -1);
      container.appendChild(em);
    } else if (token.startsWith('`')) {
      const code = document.createElement('code');
      code.textContent = token.slice(1, -1);
      container.appendChild(code);
    } else if (token.startsWith('[')) {
      const labelEnd = token.indexOf('](');
      const link = document.createElement('a');
      link.textContent = token.slice(1, labelEnd);
      link.href = match[2];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      container.appendChild(link);
    }
    lastIndex = tokenPattern.lastIndex;
  }

  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderMarkdownPreview() {
  const source = els.noteContent.value;
  els.markdownPreview.textContent = '';

  if (!source.trim()) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'Nothing to preview yet.';
    els.markdownPreview.appendChild(empty);
    return;
  }

  const lines = source.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.appendChild(code);
      els.markdownPreview.appendChild(pre);
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const heading = document.createElement(`h${level}`);
      appendInlineMarkdown(heading, headingMatch[2]);
      els.markdownPreview.appendChild(heading);
      i += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      const quote = document.createElement('blockquote');
      appendInlineMarkdown(quote, line.slice(2));
      els.markdownPreview.appendChild(quote);
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const ul = document.createElement('ul');
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        const li = document.createElement('li');
        appendInlineMarkdown(li, lines[i].replace(/^[-*]\s+/, ''));
        ul.appendChild(li);
        i += 1;
      }
      els.markdownPreview.appendChild(ul);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const ol = document.createElement('ol');
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const li = document.createElement('li');
        appendInlineMarkdown(li, lines[i].replace(/^\d+\.\s+/, ''));
        ol.appendChild(li);
        i += 1;
      }
      els.markdownPreview.appendChild(ol);
      continue;
    }

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    const p = document.createElement('p');
    appendInlineMarkdown(p, line);
    els.markdownPreview.appendChild(p);
    i += 1;
  }
}

function applyMarkdownAction(action) {
  const textarea = els.noteContent;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.slice(start, end);
  let replacement = selected;

  if (action === 'bold') replacement = `**${selected || 'bold text'}**`;
  else if (action === 'italic') replacement = `*${selected || 'italic text'}*`;
  else if (action === 'code') replacement = `\`${selected || 'code'}\``;
  else if (action === 'codeblock') replacement = `\`\`\`\n${selected || 'code block'}\n\`\`\``;
  else if (action === 'heading') replacement = `## ${selected || 'Heading'}`;
  else if (action === 'list') replacement = `- ${selected || 'List item'}`;
  else if (action === 'quote') replacement = `> ${selected || 'Quote'}`;
  else if (action === 'link') replacement = `[${selected || 'Link text'}](https://example.com)`;

  textarea.setRangeText(replacement, start, end, 'end');
  textarea.focus();
  updateCounters();
  renderMarkdownPreview();
  setDirty(true);
}

function setViewMode(mode) {
  state.viewMode = mode;
  els.contentStage.dataset.view = mode;
  for (const btn of els.viewButtons) {
    btn.classList.toggle('active', btn.dataset.view === mode);
  }
  if (mode !== 'write') {
    renderMarkdownPreview();
  }
}

/* Notes List */
function buildListQuery() {
  const params = new URLSearchParams();
  params.set('page', String(state.filters.page));
  params.set('limit', String(state.filters.limit));
  if (state.filters.search) params.set('search', state.filters.search);
  if (state.filters.tag) params.set('tag', state.filters.tag);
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
  if (state.filters.search) parts.push(`Search: "${state.filters.search}"`);
  if (state.filters.tag) parts.push(`Tag: #${state.filters.tag}`);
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
    for (const tag of note.tags || []) tagSet.add(tag);
  }
  els.quickTags.textContent = '';
  for (const tag of [...tagSet].sort()) {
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
    button.dataset.color = note.color || 'default';
    button.className = `note-item${note.id === state.selectedNoteId && !state.isCreatingNew ? ' active' : ''}`;

    const top = document.createElement('div');
    top.className = 'note-item-top';

    const title = document.createElement('span');
    title.className = 'note-item-title';
    title.textContent = note.title;
    top.appendChild(title);

    const badges = document.createElement('div');
    badges.className = 'note-item-badges';

    if (note.is_pinned) {
      const pin = document.createElement('span');
      pin.className = 'mini-badge mini-badge-pin';
      pin.textContent = 'PIN';
      badges.appendChild(pin);
    }
    if (note.checklist && note.checklist.length > 0) {
      const done = note.checklist.filter((item) => item.is_checked).length;
      const cl = document.createElement('span');
      cl.className = 'mini-badge';
      cl.textContent = `☑ ${done}/${note.checklist.length}`;
      badges.appendChild(cl);
    }
    if (note.images && note.images.length > 0) {
      const imgBadge = document.createElement('span');
      imgBadge.className = 'mini-badge';
      imgBadge.textContent = `IMG ${note.images.length}`;
      badges.appendChild(imgBadge);
    }
    if (note.summary) {
      const ai = document.createElement('span');
      ai.className = 'mini-badge mini-badge-ai';
      ai.textContent = 'AI';
      badges.appendChild(ai);
    }
    top.appendChild(badges);

    const snippet = document.createElement('p');
    snippet.className = 'note-item-snippet';
    snippet.textContent = note.content || (note.checklist?.length ? `${note.checklist.length} checklist item(s)` : 'No content yet');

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

/* Editor State & Rendering */
function setDirty(dirty) {
  state.isDirty = dirty;
  els.editorDirty.hidden = !dirty;
}

function setPinUi(pinned) {
  state.isPinned = Boolean(pinned);
  els.pinBtn.classList.toggle('active', state.isPinned);
  els.pinBtn.textContent = state.isPinned ? 'Pinned' : 'Pin';
}

function setColorUi(color) {
  state.noteColor = color || 'default';
  els.noteForm.dataset.color = state.noteColor;
  for (const dot of els.colorDots) {
    dot.classList.toggle('active', dot.dataset.color === state.noteColor);
  }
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
    removeBtn.addEventListener('click', () => {
      state.editorTags = state.editorTags.filter((item) => item !== tag);
      renderEditorTags();
      setDirty(true);
    });
    pill.append(label, removeBtn);
    els.noteTagsList.appendChild(pill);
  }
}

function renderChecklist() {
  const total = state.editorChecklist.length;
  const done = state.editorChecklist.filter((item) => item.is_checked).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  els.checklistStats.textContent = `${done} / ${total} done (${pct}%)`;
  els.checklistProgress.style.width = `${pct}%`;
  els.checklistItems.textContent = '';

  state.editorChecklist.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = `checklist-row${item.is_checked ? ' checked' : ''}`;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(item.is_checked);
    checkbox.addEventListener('change', () => {
      item.is_checked = checkbox.checked;
      renderChecklist();
      setDirty(true);
    });

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'checklist-text';
    input.maxLength = 300;
    input.value = item.text;
    input.addEventListener('input', () => {
      item.text = input.value;
      setDirty(true);
    });

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'checklist-row-btn';
    upBtn.textContent = '↑';
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', () => {
      [state.editorChecklist[index - 1], state.editorChecklist[index]] = [state.editorChecklist[index], state.editorChecklist[index - 1]];
      renderChecklist();
      setDirty(true);
    });

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'checklist-row-btn';
    downBtn.textContent = '↓';
    downBtn.disabled = index === total - 1;
    downBtn.addEventListener('click', () => {
      [state.editorChecklist[index + 1], state.editorChecklist[index]] = [state.editorChecklist[index], state.editorChecklist[index + 1]];
      renderChecklist();
      setDirty(true);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'checklist-row-btn delete';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      state.editorChecklist.splice(index, 1);
      renderChecklist();
      setDirty(true);
    });

    row.append(checkbox, input, upBtn, downBtn, delBtn);
    els.checklistItems.appendChild(row);
  });
}

function addChecklistItemFromInput() {
  const text = els.checklistAddInput.value.trim();
  if (!text) return;
  if (state.editorChecklist.length >= 100) {
    showToast('A note can have at most 100 checklist items.', 'error');
    return;
  }
  state.editorChecklist.push({ text, is_checked: false });
  els.checklistAddInput.value = '';
  renderChecklist();
  setDirty(true);
}

async function renderImages(noteId, images) {
  revokeImageUrls();
  state.editorImages = images || [];
  els.imagesCount.textContent = `${state.editorImages.length} / 10`;
  els.imagesGrid.textContent = '';

  if (!noteId || state.editorImages.length === 0) {
    return;
  }

  for (const img of state.editorImages) {
    const card = document.createElement('div');
    card.className = 'image-card';

    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = 'image-thumb-btn';

    const imgEl = document.createElement('img');
    imgEl.alt = img.filename;
    thumbBtn.appendChild(imgEl);

    const meta = document.createElement('div');
    meta.className = 'image-meta';

    const name = document.createElement('span');
    name.className = 'image-name muted';
    name.textContent = `${img.filename} · ${formatBytes(img.size_bytes)}`;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'checklist-row-btn delete';
    delBtn.textContent = '×';
    delBtn.title = 'Delete image';
    delBtn.addEventListener('click', () => deleteImage(noteId, img.id));

    meta.append(name, delBtn);
    card.append(thumbBtn, meta);
    els.imagesGrid.appendChild(card);

    try {
      const { blob } = await apiFetch(`/api/v1/notes/${noteId}/images/${img.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      state.imageObjectUrls.set(img.id, url);
      imgEl.src = url;
      thumbBtn.addEventListener('click', () => {
        els.lightboxCaption.textContent = `${img.filename} (${formatBytes(img.size_bytes)})`;
        els.lightboxImg.src = url;
        els.lightboxModal.hidden = false;
      });
    } catch {
      thumbBtn.textContent = 'Preview unavailable';
    }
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
  revokeImageUrls();
  state.selectedNoteId = null;
  state.isCreatingNew = false;
  els.noteForm.hidden = true;
  els.editorEmpty.hidden = false;
  renderNotesList();
}

function openNewNoteEditor() {
  revokeImageUrls();
  state.selectedNoteId = null;
  state.isCreatingNew = true;
  state.editorTags = [];
  state.editorChecklist = [];
  state.editorImages = [];
  clearEditorError();
  els.editorEmpty.hidden = true;
  els.noteForm.hidden = false;
  els.editorModeBadge.textContent = 'New note';
  els.editorTimestamps.textContent = '';
  els.noteTitle.value = '';
  els.noteContent.value = '';
  els.tagAddInput.value = '';
  els.checklistAddInput.value = '';
  els.deleteBtn.hidden = true;
  els.summarizeBtn.disabled = true;
  els.exportMenuBtn.disabled = true;
  els.saveBtn.textContent = 'Create note';
  setPinUi(false);
  setColorUi('default');
  renderEditorTags();
  renderChecklist();
  renderImages(null, []);
  renderSummary(null);
  renderMarkdownPreview();
  updateCounters();
  setDirty(false);
  renderNotesList();
  els.noteTitle.focus();
}

function populateEditor(note) {
  state.selectedNoteId = note.id;
  state.isCreatingNew = false;
  state.editorTags = [...(note.tags || [])];
  state.editorChecklist = (note.checklist || []).map((item) => ({
    text: item.text,
    is_checked: Boolean(item.is_checked),
  }));
  clearEditorError();
  els.editorEmpty.hidden = true;
  els.noteForm.hidden = false;
  els.editorModeBadge.textContent = `Note #${note.id}`;
  els.editorTimestamps.textContent = `Updated ${formatDate(note.updated_at)}`;
  els.noteTitle.value = note.title;
  els.noteContent.value = note.content || '';
  els.tagAddInput.value = '';
  els.checklistAddInput.value = '';
  els.deleteBtn.hidden = false;
  els.summarizeBtn.disabled = false;
  els.exportMenuBtn.disabled = false;
  els.saveBtn.textContent = 'Save';
  setPinUi(note.is_pinned);
  setColorUi(note.color);
  renderEditorTags();
  renderChecklist();
  renderImages(note.id, note.images || []);
  renderSummary(note.summary);
  renderMarkdownPreview();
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
  if (!raw) return;
  let changed = false;
  for (const tag of raw.split(',').map((t) => t.trim()).filter(Boolean)) {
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
  if (event) event.preventDefault();
  clearEditorError();
  addTagFromInput();
  addChecklistItemFromInput();

  const body = {
    title: els.noteTitle.value.trim(),
    content: els.noteContent.value,
    tags: state.editorTags,
    is_pinned: state.isPinned,
    color: state.noteColor,
    checklist: state.editorChecklist
      .map((item) => ({ text: item.text.trim(), is_checked: Boolean(item.is_checked) }))
      .filter((item) => item.text.length > 0),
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
      const res = await apiFetch(`/api/v1/notes/${state.selectedNoteId}`, { method: 'PATCH', body });
      populateEditor(res.data);
      await loadNotes();
      showToast('Saved.', 'success');
    }
    return true;
  } catch (err) {
    if (err.status === 401) {
      logout('Session expired. Please log in again.');
      return false;
    }
    showEditorError(err);
    return false;
  } finally {
    els.saveBtn.disabled = false;
  }
}

async function uploadImageFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showToast('Image must be at most 5 MB.', 'error');
    return;
  }

  // Save a brand-new note first so the uploaded image has a note_id to attach to
  if (state.isCreatingNew || !state.selectedNoteId) {
    if (!els.noteTitle.value.trim()) {
      els.noteTitle.value = file.name.replace(/\.[^.]+$/, '') || 'Untitled note';
    }
    const saved = await saveNote();
    if (!saved) return;
  }

  const formData = new FormData();
  formData.append('image', file);

  try {
    await apiFetch(`/api/v1/notes/${state.selectedNoteId}/images`, {
      method: 'POST',
      body: formData,
    });
    const refreshed = await apiFetch(`/api/v1/notes/${state.selectedNoteId}`);
    populateEditor(refreshed.data);
    await loadNotes();
    showToast('Image imported.', 'success');
  } catch (err) {
    showEditorError(err);
  }
}

async function deleteImage(noteId, imageId) {
  try {
    await apiFetch(`/api/v1/notes/${noteId}/images/${imageId}`, { method: 'DELETE' });
    const refreshed = await apiFetch(`/api/v1/notes/${noteId}`);
    populateEditor(refreshed.data);
    await loadNotes();
    showToast('Image removed.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function exportCurrentNote(format) {
  els.exportMenu.hidden = true;
  els.exportMenuBtn.setAttribute('aria-expanded', 'false');
  if (!state.selectedNoteId || state.isCreatingNew) return;

  if (state.isDirty) {
    const saved = await saveNote();
    if (!saved) return;
  }

  try {
    const { blob, disposition } = await apiFetch(
      `/api/v1/notes/${state.selectedNoteId}/export?format=${encodeURIComponent(format)}`,
      { responseType: 'blob' },
    );
    const filenameMatch = disposition.match(/filename="([^"]+)"/);
    const filename = filenameMatch ? filenameMatch[1] : `note.${format}`;

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${filename}`, 'success');
  } catch (err) {
    showEditorError(err);
  }
}

async function summarizeCurrentNote() {
  if (!state.selectedNoteId || state.isCreatingNew) return;
  clearEditorError();

  if (state.isDirty) {
    const saved = await saveNote();
    if (!saved) return;
  }

  const originalLabel = els.summarizeBtn.textContent;
  els.summarizeBtn.disabled = true;
  els.summarizeBtn.textContent = 'Summarizing…';

  try {
    const res = await apiFetch(`/api/v1/notes/${state.selectedNoteId}/summarize`, { method: 'POST' });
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
  if (!state.selectedNoteId) return;
  state.pendingDeleteId = state.selectedNoteId;
  els.deleteModalDesc.textContent = `Delete "${els.noteTitle.value || 'this note'}" permanently (including checklist items and images)?`;
  els.deleteModal.hidden = false;
  els.confirmDeleteBtn.focus();
}

function closeDeleteModal() {
  state.pendingDeleteId = null;
  els.deleteModal.hidden = true;
}

async function confirmDelete() {
  const noteId = state.pendingDeleteId;
  if (!noteId) return;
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
  els.pinBtn.addEventListener('click', () => {
    setPinUi(!state.isPinned);
    setDirty(true);
  });

  for (const dot of els.colorDots) {
    dot.addEventListener('click', () => {
      setColorUi(dot.dataset.color);
      setDirty(true);
    });
  }

  els.summarizeBtn.addEventListener('click', summarizeCurrentNote);

  els.exportMenuBtn.addEventListener('click', () => {
    const willOpen = els.exportMenu.hidden;
    els.exportMenu.hidden = !willOpen;
    els.exportMenuBtn.setAttribute('aria-expanded', String(willOpen));
  });

  for (const item of els.exportMenu.querySelectorAll('.dropdown-item')) {
    item.addEventListener('click', () => exportCurrentNote(item.dataset.format));
  }

  document.addEventListener('click', (event) => {
    if (!els.exportMenu.hidden && !event.target.closest('.dropdown')) {
      els.exportMenu.hidden = true;
      els.exportMenuBtn.setAttribute('aria-expanded', 'false');
    }
  });

  els.deleteBtn.addEventListener('click', openDeleteModal);
  els.cancelDeleteBtn.addEventListener('click', closeDeleteModal);
  els.confirmDeleteBtn.addEventListener('click', confirmDelete);
  els.deleteModal.addEventListener('click', (event) => {
    if (event.target === els.deleteModal) closeDeleteModal();
  });

  els.lightboxCloseBtn.addEventListener('click', () => { els.lightboxModal.hidden = true; });
  els.lightboxModal.addEventListener('click', (event) => {
    if (event.target === els.lightboxModal) els.lightboxModal.hidden = true;
  });

  els.noteTitle.addEventListener('input', () => { updateCounters(); setDirty(true); });
  els.noteContent.addEventListener('input', () => {
    updateCounters();
    if (state.viewMode !== 'write') renderMarkdownPreview();
    setDirty(true);
  });

  for (const btn of els.mdButtons) {
    btn.addEventListener('click', () => applyMarkdownAction(btn.dataset.md));
  }
  for (const btn of els.viewButtons) {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  }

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

  els.checklistAddBtn.addEventListener('click', addChecklistItemFromInput);
  els.checklistAddInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addChecklistItemFromInput();
    }
  });

  els.importImageBtn.addEventListener('click', () => els.imageFileInput.click());
  els.imageDropzone.addEventListener('click', () => els.imageFileInput.click());
  els.imageDropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      els.imageFileInput.click();
    }
  });
  els.imageFileInput.addEventListener('change', () => {
    const file = els.imageFileInput.files?.[0];
    els.imageFileInput.value = '';
    uploadImageFile(file);
  });

  els.imageDropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    els.imageDropzone.classList.add('dragover');
  });
  els.imageDropzone.addEventListener('dragleave', () => els.imageDropzone.classList.remove('dragover'));
  els.imageDropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    els.imageDropzone.classList.remove('dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) uploadImageFile(file);
  });

  // Allow pasting screenshots directly anywhere inside the open note editor
  document.addEventListener('paste', (event) => {
    if (els.noteForm.hidden) return;
    const items = event.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          uploadImageFile(file);
          break;
        }
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!els.lightboxModal.hidden) els.lightboxModal.hidden = true;
      else if (!els.deleteModal.hidden) closeDeleteModal();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !els.noteForm.hidden) {
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        saveNote();
      } else if (document.activeElement === els.noteContent && key === 'b') {
        event.preventDefault();
        applyMarkdownAction('bold');
      } else if (document.activeElement === els.noteContent && key === 'i') {
        event.preventDefault();
        applyMarkdownAction('italic');
      }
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
