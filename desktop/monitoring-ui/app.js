const pageSize = 24;
let page = 1;
let totalPages = 1;
let searchTimer;
let selectedFolder = null;
let selectedDate = null;

const foldersElement = document.getElementById('folders');
const dateFoldersElement = document.getElementById('date-folders');
const capturesElement = document.getElementById('captures');
const statusElement = document.getElementById('status');
const countElement = document.getElementById('count');
const pageLabel = document.getElementById('page-label');
const searchInput = document.getElementById('search');
const preview = document.getElementById('preview');
const pageControls = document.getElementById('page-controls');
const folderHeading = document.getElementById('folder-heading');
const backButton = document.getElementById('back-to-images');

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
}

function setBusy(isBusy, message) {
  statusElement.className = 'status';
  statusElement.textContent = message || '';
  document.getElementById('refresh').disabled = isBusy;
}

function showError(error) {
  foldersElement.replaceChildren();
  dateFoldersElement.replaceChildren();
  capturesElement.replaceChildren();
  countElement.textContent = '0 results';
  statusElement.className = 'status error';
  statusElement.textContent = error.message || 'Could not load images.';
}

function renderFolders(items) {
  foldersElement.innerHTML = items.map(folder => `
    <button class="folder-card" type="button" data-folder-id="${escapeHtml(folder.id)}">
      <span class="folder-icon" aria-hidden="true">📁</span>
      <span class="folder-content">
        <span class="folder-name">${escapeHtml(folder.userName)}</span>
        <span class="folder-email">${escapeHtml(folder.email)}</span>
        <span class="folder-detail">${escapeHtml(folder.role)} · ${folder.captureCount} image${folder.captureCount === 1 ? '' : 's'}</span>
        <span class="folder-detail">${folder.lastCapture ? `Latest: ${escapeHtml(formatDate(folder.lastCapture))}` : 'No screenshots yet'}</span>
      </span>
      <span class="folder-arrow" aria-hidden="true">›</span>
    </button>`).join('');
  foldersElement.querySelectorAll('.folder-card').forEach(button => {
    button.addEventListener('click', () => {
      const folder = items.find(item => item.id === button.dataset.folderId);
      if (folder) openFolder(folder);
    });
  });
}

function renderDateFolders(items) {
  const term = searchInput.value.trim().toLowerCase();
  const filtered = items.filter(folder => !term || folder.dateFolder.includes(term));
  dateFoldersElement.innerHTML = filtered.map(folder => `
    <button class="folder-card date-folder-card" type="button" data-date-folder="${escapeHtml(folder.dateFolder)}">
      <span class="folder-icon date-folder-icon" aria-hidden="true">📅</span>
      <span class="folder-content">
        <span class="folder-name">${escapeHtml(folder.dateFolder)}</span>
        <span class="folder-detail">${folder.captureCount} screenshot${folder.captureCount === 1 ? '' : 's'}</span>
        <span class="folder-detail">Latest: ${escapeHtml(formatDate(folder.lastCapture))}</span>
      </span>
      <span class="folder-arrow" aria-hidden="true">›</span>
    </button>`).join('');
  dateFoldersElement.querySelectorAll('.date-folder-card').forEach(button => {
    button.addEventListener('click', () => openDate(button.dataset.dateFolder));
  });
  countElement.textContent = `${filtered.length} date folder${filtered.length === 1 ? '' : 's'} in ${selectedFolder.userName}`;
  statusElement.textContent = filtered.length ? '' : 'No date folders with recent screenshots.';
}

function renderCaptures(items) {
  capturesElement.innerHTML = items.map(item => `
    <article class="capture-card">
      <button class="capture-image-button" type="button" data-image="${escapeHtml(item.imageUrl)}" data-caption="${escapeHtml(`${item.userName} - ${formatDate(item.capturedAt)}`)}" aria-label="Open screenshot for ${escapeHtml(item.userName)}">
        <img src="${escapeHtml(item.imageUrl)}" alt="Screen capture for ${escapeHtml(item.userName)}" loading="lazy">
      </button>
      <div class="capture-meta">
        <span class="capture-name">${escapeHtml(item.userName)}</span>
        <span class="capture-role">${escapeHtml(item.role)}</span>
        <span class="capture-email">${escapeHtml(item.email)}</span>
        <span class="capture-date">${escapeHtml(formatDate(item.capturedAt))}</span>
        <span class="capture-screen">${escapeHtml(item.screenLabel)}</span>
      </div>
    </article>`).join('');

  capturesElement.querySelectorAll('.capture-image-button').forEach(button => {
    button.addEventListener('click', () => {
      document.getElementById('preview-image').src = button.dataset.image;
      document.getElementById('preview-caption').textContent = button.dataset.caption;
      preview.showModal();
    });
  });
}

function openFolder(folder) {
  selectedFolder = folder;
  selectedDate = null;
  page = 1;
  searchInput.value = '';
  folderHeading.textContent = folder.userName;
  backButton.textContent = 'Images';
  backButton.hidden = false;
  document.querySelector('.search-label').textContent = 'Search dates';
  searchInput.placeholder = 'Search dates (YYYY-MM-DD).';
  loadDateFolders();
}

function openDate(dateFolder) {
  selectedDate = dateFolder;
  page = 1;
  searchInput.value = '';
  folderHeading.textContent = dateFolder;
  backButton.textContent = selectedFolder.userName;
  document.querySelector('.search-label').textContent = 'Search screenshots';
  searchInput.placeholder = 'Search screenshots.';
  loadCaptures();
}

async function loadFolders() {
  selectedFolder = null;
  selectedDate = null;
  foldersElement.hidden = false;
  dateFoldersElement.hidden = true;
  capturesElement.hidden = true;
  pageControls.hidden = true;
  backButton.hidden = true;
  folderHeading.textContent = 'User folders';
  document.querySelector('.search-label').textContent = 'Search users';
  searchInput.placeholder = 'Search user, email, or role.';
  setBusy(true, 'Loading user folders.');
  try {
    const params = new URLSearchParams({ search: searchInput.value.trim() });
    const response = await fetch(`/api/desktop/monitoring/captures/folders?${params}`, { cache: 'no-store' });
    if (response.status === 403) throw new Error('Only a Master Admin account can view image folders in the EXE.');
    if (!response.ok) throw new Error(`Could not load user folders (HTTP ${response.status}).`);
    const result = await response.json();
    const folders = result.folders || [];
    renderFolders(folders);
    countElement.textContent = `${folders.length} user folder${folders.length === 1 ? '' : 's'} · kept for ${result.retentionDays || 7} days`;
    statusElement.textContent = folders.length ? '' : 'No user folders with recent screenshots.';
  } catch (error) {
    showError(error);
  } finally {
    document.getElementById('refresh').disabled = false;
  }
}

async function loadDateFolders() {
  if (!selectedFolder) return loadFolders();
  foldersElement.hidden = true;
  dateFoldersElement.hidden = false;
  capturesElement.hidden = true;
  pageControls.hidden = true;
  setBusy(true, 'Loading date folders.');
  try {
    const params = new URLSearchParams({ user_id: selectedFolder.id });
    const response = await fetch(`/api/desktop/monitoring/captures/dates?${params}`, { cache: 'no-store' });
    if (response.status === 403) throw new Error('Only a Master Admin account can view image folders in the EXE.');
    if (!response.ok) throw new Error(`Could not load date folders (HTTP ${response.status}).`);
    const result = await response.json();
    renderDateFolders(result.dates || []);
  } catch (error) {
    showError(error);
  } finally {
    document.getElementById('refresh').disabled = false;
  }
}

async function loadCaptures() {
  if (!selectedFolder || !selectedDate) return loadDateFolders();
  foldersElement.hidden = true;
  dateFoldersElement.hidden = true;
  capturesElement.hidden = false;
  pageControls.hidden = false;
  setBusy(true, 'Loading screenshots.');
  try {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
      search: searchInput.value.trim(),
      user_id: selectedFolder.id,
      date_folder: selectedDate,
    });
    const response = await fetch(`/api/desktop/monitoring/captures?${params}`, { cache: 'no-store' });
    if (response.status === 403) throw new Error('Only a Master Admin account can view screenshots in the EXE.');
    if (!response.ok) throw new Error(`Could not load screenshots (HTTP ${response.status}).`);
    const result = await response.json();
    renderCaptures(result.items || []);
    totalPages = Math.max(1, Number(result.totalPages) || 1);
    page = Math.min(page, totalPages);
    countElement.textContent = `${result.total || 0} image${result.total === 1 ? '' : 's'} in ${selectedFolder.userName} · ${selectedDate}`;
    pageLabel.textContent = `Page ${page} of ${totalPages}`;
    document.getElementById('previous').disabled = page <= 1;
    document.getElementById('next').disabled = page >= totalPages;
    statusElement.textContent = result.items?.length ? '' : 'No screenshots found in this date folder.';
  } catch (error) {
    showError(error);
  } finally {
    document.getElementById('refresh').disabled = false;
  }
}

document.getElementById('refresh').addEventListener('click', () => {
  if (selectedDate) loadCaptures();
  else if (selectedFolder) loadDateFolders();
  else loadFolders();
});
document.getElementById('previous').addEventListener('click', () => { page = Math.max(1, page - 1); loadCaptures(); });
document.getElementById('next').addEventListener('click', () => { page = Math.min(totalPages, page + 1); loadCaptures(); });
document.getElementById('close-preview').addEventListener('click', () => preview.close());
backButton.addEventListener('click', () => {
  if (selectedDate) {
    selectedDate = null;
    searchInput.value = '';
    folderHeading.textContent = selectedFolder.userName;
    backButton.textContent = 'Images';
    document.querySelector('.search-label').textContent = 'Search dates';
    searchInput.placeholder = 'Search dates (YYYY-MM-DD).';
    loadDateFolders();
  } else {
    loadFolders();
  }
});
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    page = 1;
    if (selectedDate) loadCaptures();
    else if (selectedFolder) loadDateFolders();
    else loadFolders();
  }, 250);
});

loadFolders();
