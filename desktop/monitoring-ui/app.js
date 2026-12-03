const pageSize = 24;
let page = 1;
let totalPages = 1;
let searchTimer;
let selectedFolder = null;

const foldersElement = document.getElementById('folders');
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
  capturesElement.replaceChildren();
  countElement.textContent = '0 results';
  statusElement.className = 'status error';
  statusElement.textContent = error.message || 'Could not load images.';
}

function openFolder(folder) {
  selectedFolder = folder;
  page = 1;
  foldersElement.hidden = true;
  capturesElement.hidden = false;
  pageControls.hidden = false;
  backButton.hidden = false;
  folderHeading.textContent = folder.userName;
  document.querySelector('.search-label').textContent = 'Search screenshots';
  searchInput.placeholder = 'Search in this user folder…';
  loadCaptures();
}

function renderFolders(items) {
  foldersElement.innerHTML = items.map(folder => `
    <button class="folder-card" type="button" data-folder-id="${escapeHtml(folder.id)}">
      <span class="folder-icon" aria-hidden="true">📁</span>
      <span class="folder-content">
        <span class="folder-name">${escapeHtml(folder.userName)}</span>
        <span class="folder-email">${escapeHtml(folder.email)}</span>
        <span class="folder-detail">${escapeHtml(folder.role)} · ${folder.captureCount} image${folder.captureCount === 1 ? '' : 's'}</span>
        <span class="folder-detail">Latest: ${escapeHtml(formatDate(folder.lastCapture))}</span>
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

async function loadFolders() {
  selectedFolder = null;
  foldersElement.hidden = false;
  capturesElement.hidden = true;
  pageControls.hidden = true;
  backButton.hidden = true;
  folderHeading.textContent = 'User folders';
  document.querySelector('.search-label').textContent = 'Search users';
  searchInput.placeholder = 'Search user, email, or role…';
  setBusy(true, 'Loading user folders…');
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

async function loadCaptures() {
  if (!selectedFolder) return loadFolders();
  setBusy(true, 'Loading screenshots…');
  try {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
      search: searchInput.value.trim(),
      user_id: selectedFolder.id,
    });
    const response = await fetch(`/api/desktop/monitoring/captures?${params}`, { cache: 'no-store' });
    if (response.status === 403) throw new Error('Only a Master Admin account can view screenshots in the EXE.');
    if (!response.ok) throw new Error(`Could not load screenshots (HTTP ${response.status}).`);
    const result = await response.json();
    renderCaptures(result.items || []);
    totalPages = Math.max(1, Number(result.totalPages) || 1);
    page = Math.min(page, totalPages);
    countElement.textContent = `${result.total || 0} image${result.total === 1 ? '' : 's'} in ${selectedFolder.userName}'s folder · kept for ${result.retentionDays || 7} days`;
    pageLabel.textContent = `Page ${page} of ${totalPages}`;
    document.getElementById('previous').disabled = page <= 1;
    document.getElementById('next').disabled = page >= totalPages;
    statusElement.textContent = result.items?.length ? '' : 'No screenshots found in this user folder.';
  } catch (error) {
    showError(error);
  } finally {
    document.getElementById('refresh').disabled = false;
  }
}

document.getElementById('refresh').addEventListener('click', () => (selectedFolder ? loadCaptures() : loadFolders()));
document.getElementById('previous').addEventListener('click', () => { page = Math.max(1, page - 1); loadCaptures(); });
document.getElementById('next').addEventListener('click', () => { page = Math.min(totalPages, page + 1); loadCaptures(); });
document.getElementById('close-preview').addEventListener('click', () => preview.close());
backButton.addEventListener('click', () => loadFolders());
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    page = 1;
    selectedFolder ? loadCaptures() : loadFolders();
  }, 250);
});

loadFolders();
