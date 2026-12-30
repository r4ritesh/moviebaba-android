// MovieBaba — Main SPA Controller
import { CATALOG, GENRES, LANGUAGES, NOTIFICATIONS, PROFILES, QUALITY_TIERS } from './data.js';
import { CinemaPlayer } from './player.js';
import {
  clearCompletedDownloads,
  formatBytesMB,
  formatTime,
  getCatalogForProfile,
  getDownloadForTitle,
  getProfile,
  getUsedStorageMB,
  isDownloaded,
  isInMyList,
  markNotificationsRead,
  queueDownload,
  removeContinueWatching,
  removeDownload,
  setProfile,
  state,
  subscribe,
  toggleMyList,
  togglePauseDownload,
  updatePrefs,
} from './state.js';

const mainEl = document.getElementById('appMain');
const navbar = document.getElementById('navbar');
const searchWrap = document.getElementById('searchWrap');
const searchToggle = document.getElementById('searchToggle');
const searchInput = document.getElementById('searchInput');
const searchClear = document.getElementById('searchClear');
const notifBtn = document.getElementById('notifBtn');
const notifMenu = document.getElementById('notifMenu');
const notifDot = document.getElementById('notifDot');
const profileBtn = document.getElementById('profileBtn');
const profileMenu = document.getElementById('profileMenu');
const detailModal = document.getElementById('detailModal');
const detailContent = document.getElementById('detailContent');
const qualityModal = document.getElementById('qualityModal');
const qualityContent = document.getElementById('qualityContent');
const toastStack = document.getElementById('toastStack');

let currentRoute = 'home';
let selectedGenre = 'All';
let selectedLanguage = 'All';
let sortBy = 'featured';
let searchQuery = '';
let heroIndex = 0;
let heroTimer = null;
let heroPaused = false;
let lastDlSignature = '';

const ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><circle cx="12" cy="8" r="0.8" fill="currentColor"/></svg>`,
  chevronL: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>`,
  chevronR: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`,
};

function findItem(id) {
  return CATALOG.find((x) => x.id === id);
}

function showToast(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(24px)';
    el.style.transition = '0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3000);
}

const player = new CinemaPlayer({
  onOpenDownload: (item, epNum) => openQualityModal(item, epNum),
  onNotify: (msg) => showToast(msg, 'info'),
});

/* ==========================================================================
   Download Progress Engine (Realistic Background Download Queue)
   ========================================================================== */
setInterval(() => {
  let changed = false;
  let completedTitle = null;
  for (const dl of state.downloads) {
    if (dl.status === 'downloading') {
      const speedFactor = dl.quality === '4K' ? 4.2 : dl.quality === '1080p' ? 7.8 : dl.quality === '720p' ? 12.5 : 19;
      dl.progress = Math.min(100, dl.progress + speedFactor + Math.random() * 4.5);
      changed = true;
      if (dl.progress >= 100) {
        dl.progress = 100;
        dl.status = 'completed';
        completedTitle = findItem(dl.titleId);
      }
    }
  }
  if (changed) {
    updateBadges();
    try {
      localStorage.setItem('moviebaba_state_v1', JSON.stringify(state));
    } catch { /* ignore */ }
    if (currentRoute === 'downloads') {
      patchDownloadProgressDOM();
    }
    if (completedTitle) {
      showToast(`"${completedTitle.title}" downloaded & ready offline!`, 'success');
      if (currentRoute === 'downloads') renderDownloadsPage();
    }
  }
}, 420);

function patchDownloadProgressDOM() {
  const usedMB = getUsedStorageMB();
  const quotaMB = state.prefs.storageQuotaGB * 1024;
  const storageText = document.getElementById('storageUsedText');
  const storageFill = document.getElementById('storageFill');
  if (storageText) storageText.textContent = formatBytesMB(usedMB);
  if (storageFill) storageFill.style.width = `${Math.min(100, (usedMB / quotaMB) * 100)}%`;

  for (const dl of state.downloads) {
    const bar = document.querySelector(`[data-dl-bar="${dl.id}"]`);
    const label = document.querySelector(`[data-dl-label="${dl.id}"]`);
    if (bar) bar.style.width = `${dl.progress.toFixed(0)}%`;
    if (label) {
      if (dl.status === 'paused') {
        label.textContent = `Paused at ${dl.progress.toFixed(0)}% · ${formatBytesMB(dl.sizeMB * (dl.progress / 100))} of ${formatBytesMB(dl.sizeMB)}`;
      } else if (dl.status === 'downloading') {
        const mbps = (8 + Math.random() * 6).toFixed(1);
        label.textContent = `Downloading ${dl.progress.toFixed(0)}% · ${mbps} MB/s · ${formatBytesMB(dl.sizeMB * (dl.progress / 100))} / ${formatBytesMB(dl.sizeMB)}`;
      }
    }
  }
}

/* ==========================================================================
   Header, Badges, Notifications, Profiles
   ========================================================================== */
function updateBadges() {
  const myBadge = document.getElementById('myListBadge');
  const dlBadge = document.getElementById('downloadsBadge');
  const mobDlBadge = document.getElementById('mobDownloadsBadge');

  const listCount = state.myList.length;
  myBadge.textContent = listCount;
  myBadge.classList.toggle('hidden', listCount === 0);

  const dlCount = state.downloads.length;
  dlBadge.textContent = dlCount;
  dlBadge.classList.toggle('hidden', dlCount === 0);
  mobDlBadge.textContent = dlCount;
  mobDlBadge.classList.toggle('hidden', dlCount === 0);

  notifDot.classList.toggle('hidden', state.notificationsRead);
}

function renderDropdowns() {
  const profile = getProfile();
  const av = document.getElementById('currentAvatar');
  av.textContent = profile.initial;
  av.style.background = profile.gradient;

  document.getElementById('profileList').innerHTML = PROFILES.map((p) => `
    <button class="dropdown-item ${p.id === profile.id ? 'active' : ''}" data-profile-id="${p.id}">
      <span class="profile-row-avatar" style="background:${p.gradient}">${p.initial}</span>
      <span class="profile-row-info">
        <strong>${p.name}</strong>
        <small>${p.role}</small>
      </span>
    </button>
  `).join('');

  document.getElementById('notifList').innerHTML = NOTIFICATIONS.map((n) => {
    const item = findItem(n.itemId);
    if (!item) return '';
    return `
      <div class="notif-item" style="cursor:pointer" data-open-detail="${item.id}">
        <img src="${item.heroImage}" alt="${item.title}" />
        <div>
          <p>${n.text}</p>
          <small>${n.time}</small>
        </div>
      </div>
    `;
  }).join('');
}

/* ==========================================================================
   Card Templates
   ========================================================================== */
function formatRuntime(item) {
  if (item.type === 'series') return `${item.seasons} Season${item.seasons > 1 ? 's' : ''}`;
  const h = Math.floor(item.durationMin / 60);
  const m = item.durationMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function wideCardHTML(item, { progress = null, episodeNum = null, removableCW = false } = {}) {
  const saved = isInMyList(item.id);
  const dlDone = isDownloaded(item.id);
  const topLeftBadge = dlDone
    ? `<span class="pill-mini downloaded">Offline Ready</span>`
    : item.openFilm
      ? `<span class="pill-mini free">Open Film</span>`
      : item.isNew
        ? `<span class="pill-mini new">New</span>`
        : `<span class="pill-mini">${item.quality}</span>`;

  return `
    <article class="card-wide" data-open-detail="${item.id}">
      <div class="card-media">
        <img src="${item.heroImage}" alt="${item.title}" loading="lazy" onerror="this.onerror=null;this.src='${item.posterImage}'" />
        <div class="card-badges-top">
          ${topLeftBadge}
          ${removableCW
            ? `<button class="cw-remove" data-remove-cw="${item.id}" title="Remove from Continue Watching">&times;</button>`
            : `<span class="pill-mini">${item.ageRating}</span>`}
        </div>
        ${progress !== null ? `<div class="cw-bar-wrap"><div class="cw-bar-fill" style="width:${Math.round(progress * 100)}%"></div></div>` : ''}
      </div>
      <div class="card-body">
        <div class="card-title-row">
          <h3 class="card-title">${item.title}</h3>
          <span class="card-rating">&#9733; ${item.rating}</span>
        </div>
        <div class="card-meta">
          <span class="match-score">${item.match}% Match</span>
          <span>&middot;</span>
          <span>${episodeNum ? `E${episodeNum} · ` : ''}${formatRuntime(item)}</span>
          <span>&middot;</span>
          <span>${item.genres[0]}</span>
        </div>
        <div class="card-quick-actions">
          <button class="qa-btn play" data-play-id="${item.id}" title="Watch Now">${ICONS.play}</button>
          <button class="qa-btn dl" data-dl-id="${item.id}" title="Download">${dlDone ? ICONS.check : ICONS.download}</button>
          <button class="qa-btn ${saved ? 'saved' : ''}" data-list-id="${item.id}" title="${saved ? 'Remove from My List' : 'Add to My List'}">${saved ? ICONS.check : ICONS.plus}</button>
          <span class="qa-spacer"></span>
          <button class="qa-btn" data-open-detail="${item.id}" title="More Info">${ICONS.info}</button>
        </div>
      </div>
    </article>
  `;
}

function top10CardHTML(item, rank) {
  return `
    <div class="top10-item" data-open-detail="${item.id}">
      <span class="rank-number">${rank}</span>
      <div class="card-poster">
        <div class="card-poster-img">
          <img src="${item.posterImage}" alt="${item.title}" loading="lazy" />
        </div>
        <div class="card-poster-caption">
          <h4>${item.title}</h4>
          <span>&#9733; ${item.rating} &middot; ${item.genres[0]}</span>
        </div>
      </div>
    </div>
  `;
}

function carouselSectionHTML(title, innerHTML, { moreRoute = null, id = '' } = {}) {
  return `
    <section class="row-section" ${id ? `id="${id}"` : ''}>
      <div class="row-header">
        <h2 class="row-title"><span class="accent-bar"></span>${title}</h2>
        ${moreRoute ? `<button class="row-more" data-route-jump="${moreRoute}">See all &rsaquo;</button>` : ''}
      </div>
      <div class="carousel-shell">
        <button class="carousel-btn left" data-scroll-dir="-1" aria-label="Scroll left">${ICONS.chevronL}</button>
        <div class="carousel-track">${innerHTML}</div>
        <button class="carousel-btn right" data-scroll-dir="1" aria-label="Scroll right">${ICONS.chevronR}</button>
      </div>
    </section>
  `;
}

/* ==========================================================================
   Hero Spotlight Carousel (Hotstar + Netflix Style)
   ========================================================================== */
function getHeroItems() {
  const catalog = getCatalogForProfile();
  const heroes = catalog.filter((i) => i.hero);
  return heroes.length ? heroes : catalog.slice(0, 4);
}

function renderHeroHTML(items) {
  if (heroIndex >= items.length) heroIndex = 0;
  const active = items[heroIndex];
  const saved = isInMyList(active.id);
  const dlDone = isDownloaded(active.id);

  return `
    <section class="hero ${heroPaused ? 'paused' : ''}" id="heroSection">
      <div class="hero-slides">
        ${items.map((it, i) => `
          <div class="hero-slide ${i === heroIndex ? 'active' : ''}">
            <img src="${it.heroImage}" alt="${it.title}" />
          </div>
        `).join('')}
      </div>
      <div class="hero-vignette-left"></div>
      <div class="hero-vignette-bottom"></div>

      <button class="hero-arrow prev" id="heroPrev" aria-label="Previous featured">${ICONS.chevronL}</button>
      <button class="hero-arrow next" id="heroNext" aria-label="Next featured">${ICONS.chevronR}</button>

      <div class="hero-content" id="heroContent">
        <div class="hero-kicker">
          <span class="live-dot"></span>
          ${active.trendingRank ? `#${active.trendingRank} in Movies Today` : active.openFilm ? 'Free Open-License Film' : 'MovieBaba Spotlight'}
        </div>
        <h1 class="hero-title">${active.title}</h1>
        <div class="hero-meta">
          <span class="rating-pill">&#9733; ${active.rating}</span>
          <span class="meta-dot">&bull;</span>
          <span>${active.year}</span>
          <span class="meta-dot">&bull;</span>
          <span>${formatRuntime(active)}</span>
          <span class="meta-badge">${active.ageRating}</span>
          <span class="meta-badge uhd">${active.quality}</span>
          <span class="meta-badge">${active.audio}</span>
        </div>
        <p class="hero-synopsis">${active.synopsis}</p>
        <div class="hero-genres">
          ${active.genres.map((g) => `<span class="genre-tag">${g}</span>`).join('')}
        </div>
        <div class="hero-actions">
          <button class="btn btn-play" data-play-id="${active.id}">${ICONS.play} Watch Now</button>
          <button class="btn btn-download" data-dl-id="${active.id}">${dlDone ? ICONS.check : ICONS.download} ${dlDone ? 'Downloaded' : 'Download'}</button>
          <button class="btn btn-glass ${saved ? 'active' : ''}" data-list-id="${active.id}">${saved ? ICONS.check : ICONS.plus} ${saved ? 'In My List' : 'My List'}</button>
          <button class="btn btn-glass" data-open-detail="${active.id}">${ICONS.info} More Info</button>
        </div>
      </div>

      <div class="hero-thumbs" aria-label="Featured titles">
        ${items.map((it, i) => `
          <button class="hero-thumb ${i === heroIndex ? 'active' : ''}" data-hero-idx="${i}" title="${it.title}">
            <img src="${it.heroImage}" alt="${it.title}" />
            <span class="hero-thumb-progress"></span>
          </button>
        `).join('')}
      </div>
    </section>
  `;
}

function startHeroAutoRotate() {
  stopHeroAutoRotate();
  if (currentRoute !== 'home') return;
  heroTimer = setInterval(() => {
    if (heroPaused || currentRoute !== 'home' || player.isOpen || !detailModal.classList.contains('hidden')) return;
    const heroes = getHeroItems();
    heroIndex = (heroIndex + 1) % heroes.length;
    updateHeroOnly();
  }, 7000);
}

function stopHeroAutoRotate() {
  clearInterval(heroTimer);
  heroTimer = null;
}

function updateHeroOnly() {
  const existing = document.getElementById('heroSection');
  if (!existing) return;
  const heroes = getHeroItems();
  existing.outerHTML = renderHeroHTML(heroes);
  bindHeroHover();
}

function bindHeroHover() {
  const h = document.getElementById('heroSection');
  if (!h) return;
  h.addEventListener('mouseenter', () => { heroPaused = true; h.classList.add('paused'); });
  h.addEventListener('mouseleave', () => { heroPaused = false; h.classList.remove('paused'); });
}

/* ==========================================================================
   Page Views
   ========================================================================== */
function renderHome() {
  const catalog = getCatalogForProfile();
  const heroes = getHeroItems();
  const filtered = selectedGenre === 'All'
    ? catalog
    : catalog.filter((i) => i.genres.includes(selectedGenre));

  // Continue watching rows
  const cwEntries = Object.entries(state.continueWatching)
    .map(([id, info]) => ({ item: findItem(id), info }))
    .filter((x) => x.item && (!getProfile().kids || x.item.kidsSafe))
    .sort((a, b) => b.info.updatedAt - a.info.updatedAt);

  const top10 = [...catalog]
    .filter((i) => i.trendingRank)
    .sort((a, b) => a.trendingRank - b.trendingRank);

  const openFilms = catalog.filter((i) => i.openFilm);
  const series = catalog.filter((i) => i.type === 'series');
  const sciFiAction = catalog.filter((i) => i.genres.some((g) => g === 'Sci-Fi' || g === 'Action'));
  const thrillers = catalog.filter((i) => i.genres.some((g) => g === 'Thriller' || g === 'Mystery' || g === 'Crime'));

  mainEl.innerHTML = `
    ${renderHeroHTML(heroes)}
    <div class="sections-wrap">
      <div class="genre-strip" role="tablist" aria-label="Filter by genre">
        ${GENRES.map((g) => `
          <button class="chip ${selectedGenre === g ? 'active' : ''}" data-genre-chip="${g}">${g}</button>
        `).join('')}
      </div>

      ${selectedGenre !== 'All' ? `
        <section class="page-shell" style="padding-top:12px;min-height:auto">
          <div class="row-header" style="padding:0;margin-bottom:18px">
            <h2 class="row-title"><span class="accent-bar"></span>${selectedGenre} Picks (${filtered.length})</h2>
            <button class="row-more" data-genre-chip="All">Clear filter &times;</button>
          </div>
          <div class="catalog-grid">
            ${filtered.map((it) => wideCardHTML(it)).join('')}
          </div>
        </section>
      ` : `
        ${cwEntries.length ? carouselSectionHTML(
          'Continue Watching',
          cwEntries.map(({ item, info }) => wideCardHTML(item, {
            progress: info.progress,
            episodeNum: info.episodeNum,
            removableCW: true,
          })).join('')
        ) : ''}

        ${top10.length ? carouselSectionHTML(
          'Top 10 Trending Today',
          top10.map((it, idx) => top10CardHTML(it, idx + 1)).join(''),
          { moreRoute: 'trending' }
        ) : ''}

        ${openFilms.length ? carouselSectionHTML(
          'Free Open-License Films (Direct MP4)',
          openFilms.map((it) => wideCardHTML(it)).join('')
        ) : ''}

        ${sciFiAction.length ? carouselSectionHTML(
          'Sci-Fi & Action Blockbusters',
          sciFiAction.map((it) => wideCardHTML(it)).join(''),
          { moreRoute: 'movies' }
        ) : ''}

        ${series.length ? carouselSectionHTML(
          'Binge-Worthy Original Series',
          series.map((it) => wideCardHTML(it)).join(''),
          { moreRoute: 'series' }
        ) : ''}

        ${thrillers.length ? carouselSectionHTML(
          'Edge-of-Your-Seat Thrillers & Crime',
          thrillers.map((it) => wideCardHTML(it)).join('')
        ) : ''}
      `}
    </div>
  `;
  bindHeroHover();
  startHeroAutoRotate();
}

function getFilteredGridItems(baseItems) {
  let items = [...baseItems];
  if (selectedGenre !== 'All') {
    items = items.filter((i) => i.genres.includes(selectedGenre));
  }
  if (selectedLanguage !== 'All') {
    items = items.filter((i) => i.languages.includes(selectedLanguage));
  }
  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    items = items.filter((i) =>
      i.title.toLowerCase().includes(q) ||
      i.genres.some((g) => g.toLowerCase().includes(q)) ||
      i.cast.some((c) => c.toLowerCase().includes(q)) ||
      i.director.toLowerCase().includes(q) ||
      i.languages.some((l) => l.toLowerCase().includes(q)) ||
      String(i.year).includes(q)
    );
  }
  if (sortBy === 'rating') items.sort((a, b) => b.rating - a.rating);
  else if (sortBy === 'newest') items.sort((a, b) => b.year - a.year || b.rating - a.rating);
  else if (sortBy === 'az') items.sort((a, b) => a.title.localeCompare(b.title));
  return items;
}

function renderCatalogPage({ heading, subtitle, baseItems, emptyTitle, emptyDesc }) {
  stopHeroAutoRotate();
  const items = getFilteredGridItems(baseItems);

  mainEl.innerHTML = `
    <div class="page-shell">
      <div class="page-header">
        <div>
          <h1 class="page-title">${heading}</h1>
          <p class="page-subtitle">${subtitle}</p>
        </div>
        <span class="meta-badge uhd">${items.length} Title${items.length === 1 ? '' : 's'}</span>
      </div>

      <div class="filter-bar">
        <div class="filter-pills">
          ${GENRES.slice(0, 8).map((g) => `
            <button class="chip ${selectedGenre === g ? 'active' : ''}" data-genre-chip="${g}">${g}</button>
          `).join('')}
        </div>
        <div class="filter-selects">
          <select class="ui-select" id="langSelect" aria-label="Filter by language">
            ${LANGUAGES.map((l) => `<option value="${l}" ${selectedLanguage === l ? 'selected' : ''}>${l === 'All' ? 'All Languages' : l}</option>`).join('')}
          </select>
          <select class="ui-select" id="sortSelect" aria-label="Sort titles">
            <option value="featured" ${sortBy === 'featured' ? 'selected' : ''}>Featured</option>
            <option value="rating" ${sortBy === 'rating' ? 'selected' : ''}>Highest Rated</option>
            <option value="newest" ${sortBy === 'newest' ? 'selected' : ''}>Newest First</option>
            <option value="az" ${sortBy === 'az' ? 'selected' : ''}>Title A–Z</option>
          </select>
        </div>
      </div>

      ${items.length ? `
        <div class="catalog-grid">
          ${items.map((it) => wideCardHTML(it)).join('')}
        </div>
      ` : `
        <div class="empty-state">
          <div class="empty-icon">${ICONS.info}</div>
          <h3>${emptyTitle}</h3>
          <p>${emptyDesc}</p>
          <button class="btn btn-download btn-sm" id="resetFiltersBtn">Reset Filters &amp; Explore</button>
        </div>
      `}
    </div>
  `;

  document.getElementById('langSelect')?.addEventListener('change', (e) => {
    selectedLanguage = e.target.value;
    renderCurrentRoute();
  });
  document.getElementById('sortSelect')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    renderCurrentRoute();
  });
  document.getElementById('resetFiltersBtn')?.addEventListener('click', () => {
    selectedGenre = 'All';
    selectedLanguage = 'All';
    searchQuery = '';
    searchInput.value = '';
    navigate('home');
  });
}

function renderDownloadsPage() {
  stopHeroAutoRotate();
  const usedMB = getUsedStorageMB();
  const quotaMB = state.prefs.storageQuotaGB * 1024;
  const pct = Math.min(100, (usedMB / quotaMB) * 100);
  const active = state.downloads.filter((d) => d.status !== 'completed');
  const completed = state.downloads.filter((d) => d.status === 'completed');

  const dlRow = (dl) => {
    const item = findItem(dl.titleId);
    if (!item) return '';
    const epLabel = dl.episodeNum ? ` · Episode ${dl.episodeNum}` : '';
    const statusText = dl.status === 'completed'
      ? `Downloaded · ${formatBytesMB(dl.sizeMB)} · Ready to watch offline`
      : dl.status === 'paused'
        ? `Paused at ${dl.progress.toFixed(0)}% · ${formatBytesMB(dl.sizeMB * (dl.progress / 100))} of ${formatBytesMB(dl.sizeMB)}`
        : `Downloading ${dl.progress.toFixed(0)}% · ${formatBytesMB(dl.sizeMB * (dl.progress / 100))} / ${formatBytesMB(dl.sizeMB)}`;

    return `
      <div class="dl-item">
        <div class="dl-thumb" data-play-offline="${dl.id}">
          <img src="${item.heroImage}" alt="${item.title}" />
          <div class="card-badges-top">
            <span class="pill-mini ${dl.status === 'completed' ? 'downloaded' : ''}">${dl.quality}</span>
          </div>
        </div>
        <div class="dl-info">
          <h3>${item.title}${epLabel}</h3>
          <div class="dl-meta">
            <span>${item.year}</span>
            <span>&middot;</span>
            <span>${formatRuntime(item)}</span>
            <span>&middot;</span>
            <span>${item.audio}</span>
            ${item.openFilm ? `<span>&middot;</span><span style="color:#86efac">Direct MP4 Available</span>` : ''}
          </div>
          <div class="dl-progress-bar">
            <div class="dl-progress-fill ${dl.status === 'paused' ? 'paused' : dl.status === 'completed' ? 'done' : ''}" data-dl-bar="${dl.id}" style="width:${dl.progress.toFixed(0)}%"></div>
          </div>
          <div class="dl-status-line" data-dl-label="${dl.id}">${statusText}</div>
        </div>
        <div class="dl-actions">
          ${dl.status === 'completed' ? `
            <button class="btn btn-play btn-sm" data-play-offline="${dl.id}">${ICONS.play} Watch Offline</button>
            <button class="btn btn-glass btn-sm" data-save-file="${dl.id}" title="Save file to your device">${ICONS.download} Save File</button>
          ` : `
            <button class="btn btn-glass btn-sm" data-toggle-pause="${dl.id}">${dl.status === 'paused' ? 'Resume' : 'Pause'}</button>
          `}
          <button class="btn btn-danger btn-sm" data-remove-dl="${dl.id}" title="Delete download">${ICONS.trash}</button>
        </div>
      </div>
    `;
  };

  mainEl.innerHTML = `
    <div class="page-shell">
      <div class="page-header">
        <div>
          <h1 class="page-title">Offline Downloads</h1>
          <p class="page-subtitle">Manage saved movies &amp; episodes ready to stream anytime with zero buffering.</p>
        </div>
        ${completed.length ? `<button class="btn btn-danger btn-sm" id="clearCompletedBtn">${ICONS.trash} Clear Completed</button>` : ''}
      </div>

      <div class="storage-card">
        <div>
          <div class="storage-meter-label">
            <span>Device Download Storage</span>
            <strong id="storageUsedText">${formatBytesMB(usedMB)}</strong>
          </div>
          <div class="storage-bar">
            <div class="storage-bar-fill" id="storageFill" style="width:${pct.toFixed(1)}%"></div>
          </div>
          <p class="storage-hint">${formatBytesMB(Math.max(0, quotaMB - usedMB))} available of ${state.prefs.storageQuotaGB} GB allocated for MovieBaba offline media.</p>
        </div>
        <div class="dl-prefs">
          <div class="pref-row">
            <span>Download on Wi-Fi Only</span>
            <label class="switch">
              <input type="checkbox" id="wifiToggle" ${state.prefs.wifiOnly ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>
          <div class="pref-row">
            <span>Default Download Quality</span>
            <select class="ui-select" id="defaultQualSelect">
              ${QUALITY_TIERS.map((q) => `<option value="${q.id}" ${state.prefs.defaultQuality === q.id ? 'selected' : ''}>${q.label}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      ${active.length ? `
        <h2 class="dl-section-title">Active Queue <span class="meta-badge uhd">${active.length}</span></h2>
        <div class="dl-list">${active.map(dlRow).join('')}</div>
      ` : ''}

      <h2 class="dl-section-title">Downloaded &amp; Ready Offline <span class="meta-badge">${completed.length}</span></h2>
      ${completed.length ? `
        <div class="dl-list">${completed.map(dlRow).join('')}</div>
      ` : `
        <div class="empty-state">
          <div class="empty-icon">${ICONS.download}</div>
          <h3>No downloaded titles yet</h3>
          <p>Click the Download button on any movie or episode to choose your quality and watch offline.</p>
          <button class="btn btn-download btn-sm" data-route-jump="movies">Browse Movies</button>
        </div>
      `}
    </div>
  `;

  document.getElementById('wifiToggle')?.addEventListener('change', (e) => {
    updatePrefs({ wifiOnly: e.target.checked });
    showToast(e.target.checked ? 'Wi-Fi Only downloads enabled' : 'Mobile data downloads allowed');
  });
  document.getElementById('defaultQualSelect')?.addEventListener('change', (e) => {
    updatePrefs({ defaultQuality: e.target.value });
    showToast(`Default quality set to ${e.target.value}`);
  });
  document.getElementById('clearCompletedBtn')?.addEventListener('click', () => {
    clearCompletedDownloads();
    showToast('Cleared completed downloads');
    renderDownloadsPage();
  });
}

function renderCurrentRoute() {
  // Update nav active states
  document.querySelectorAll('.nav-link, .mob-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === currentRoute);
  });

  const catalog = getCatalogForProfile();

  if (currentRoute === 'home') {
    renderHome();
  } else if (currentRoute === 'movies') {
    renderCatalogPage({
      heading: 'Movies',
      subtitle: 'Blockbusters, indie gems, and open-license 4K cinema ready to watch or download.',
      baseItems: catalog.filter((i) => i.type === 'movie'),
      emptyTitle: 'No movies match your filters',
      emptyDesc: 'Try switching genre or language filters to explore more films.',
    });
  } else if (currentRoute === 'series') {
    renderCatalogPage({
      heading: 'Web Series & Originals',
      subtitle: 'Gripping multi-episode dramas, mysteries, and adrenaline-fueled documentaries.',
      baseItems: catalog.filter((i) => i.type === 'series'),
      emptyTitle: 'No series match your filters',
      emptyDesc: 'Clear your filters to see every original series in the catalog.',
    });
  } else if (currentRoute === 'trending') {
    renderCatalogPage({
      heading: 'Top 10 Trending',
      subtitle: 'The most watched and most downloaded titles on MovieBaba right now.',
      baseItems: [...catalog].filter((i) => i.trendingRank).sort((a, b) => a.trendingRank - b.trendingRank),
      emptyTitle: 'Nothing matches that filter',
      emptyDesc: 'Switch back to All genres to view the full Top 10 list.',
    });
  } else if (currentRoute === 'mylist') {
    const saved = state.myList.map(findItem).filter(Boolean).filter((i) => !getProfile().kids || i.kidsSafe);
    renderCatalogPage({
      heading: 'My Watchlist',
      subtitle: 'Your saved movies and series synced for instant playback.',
      baseItems: saved,
      emptyTitle: 'Your watchlist is empty',
      emptyDesc: 'Tap the + button on any title to save it here for later.',
    });
  } else if (currentRoute === 'search') {
    renderCatalogPage({
      heading: searchQuery ? `Results for “${searchQuery}”` : 'Search Catalog',
      subtitle: 'Search across movie titles, directors, cast, genres, languages, and years.',
      baseItems: catalog,
      emptyTitle: `No matches for “${searchQuery}”`,
      emptyDesc: 'Try searching for “Orbital”, “Sintel”, “Sci-Fi”, “Hindi”, or “2026”.',
    });
  } else if (currentRoute === 'downloads') {
    renderDownloadsPage();
  }
  updateBadges();
}

function navigate(route, { keepFilters = false } = {}) {
  currentRoute = route;
  if (!keepFilters && route !== 'search') {
    selectedGenre = 'All';
    selectedLanguage = 'All';
  }
  if (location.hash !== `#${route}`) {
    history.replaceState(null, '', `#${route}`);
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
  renderCurrentRoute();
}

/* ==========================================================================
   Detail Modal
   ========================================================================== */
function openDetailModal(itemId) {
  const item = findItem(itemId);
  if (!item) return;
  const saved = isInMyList(item.id);
  const dlDone = isDownloaded(item.id);
  const similar = getCatalogForProfile()
    .filter((x) => x.id !== item.id && x.genres.some((g) => item.genres.includes(g)))
    .slice(0, 3);

  detailContent.innerHTML = `
    <div class="detail-hero">
      <img src="${item.heroImage}" alt="${item.title}" />
      <div class="detail-hero-overlay">
        <div class="hero-kicker" style="margin-bottom:10px;width:fit-content">
          <span class="live-dot"></span>
          ${item.openFilm ? 'Creative Commons Open Film' : item.type === 'series' ? 'MovieBaba Original Series' : 'MovieBaba Premiere'}
        </div>
        <h2 class="detail-hero-title" id="detailTitle">${item.title}</h2>
        <div class="hero-actions">
          <button class="btn btn-play btn-sm" data-play-id="${item.id}">${ICONS.play} ${state.continueWatching[item.id] ? 'Resume' : 'Watch Now'}</button>
          <button class="btn btn-download btn-sm" data-dl-id="${item.id}">${dlDone ? ICONS.check : ICONS.download} ${dlDone ? 'Downloaded' : 'Download'}</button>
          <button class="btn btn-glass btn-sm ${saved ? 'active' : ''}" data-list-id="${item.id}">${saved ? ICONS.check : ICONS.plus} ${saved ? 'In My List' : 'My List'}</button>
        </div>
      </div>
    </div>

    <div class="detail-body">
      <div class="hero-meta" style="margin-bottom:6px">
        <span class="match-score">${item.match}% Match</span>
        <span class="rating-pill">&#9733; ${item.rating}/10</span>
        <span>${item.year}</span>
        <span>${formatRuntime(item)}</span>
        <span class="meta-badge">${item.ageRating}</span>
        <span class="meta-badge uhd">${item.quality}</span>
        <span class="meta-badge">${item.audio}</span>
      </div>

      <div class="detail-cols">
        <div>
          <p class="detail-synopsis">${item.synopsis}</p>
          <div class="hero-genres" style="margin-bottom:0">
            ${item.genres.map((g) => `<span class="genre-tag">${g}</span>`).join('')}
          </div>
        </div>
        <div class="detail-facts">
          <div><span>Director: </span><strong>${item.director}</strong></div>
          <div><span>Cast: </span><strong>${item.cast.join(', ')}</strong></div>
          <div><span>Languages: </span><strong>${item.languages.join(', ')}</strong></div>
          <div><span>Subtitles: </span><strong>English, Hindi (CC)</strong></div>
          ${item.openFilm ? `<div><span>License: </span><strong style="color:#86efac">Free MP4 Stream &amp; Download</strong></div>` : ''}
        </div>
      </div>

      ${item.episodes?.length ? `
        <div class="episodes-head">
          <h3>Episodes <span class="meta-badge" style="margin-left:6px">Season 1</span></h3>
        </div>
        <div class="episodes-list">
          ${item.episodes.map((ep) => `
            <div class="ep-row" data-play-ep="${item.id}:${ep.num}">
              <span class="ep-num">${ep.num}</span>
              <div class="ep-thumb"><img src="${item.heroImage}" alt="${ep.title}" /></div>
              <div class="ep-info">
                <h4>${ep.title} <span style="color:var(--text-muted);font-weight:500;font-size:0.78rem;margin-left:6px">${ep.duration}</span></h4>
                <p>${ep.desc}</p>
              </div>
              <button class="qa-btn dl" data-dl-ep="${item.id}:${ep.num}" title="Download Episode ${ep.num}">${ICONS.download}</button>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${similar.length ? `
        <h3 style="margin-top:26px;font-size:1.1rem">More Like This</h3>
        <div class="similar-grid">
          ${similar.map((s) => `
            <div class="similar-card" data-open-detail="${s.id}">
              <img src="${s.heroImage}" alt="${s.title}" />
              <div class="similar-card-info">
                <h4>${s.title}</h4>
                <span>&#9733; ${s.rating} &middot; ${s.year} &middot; ${s.genres[0]}</span>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;

  detailModal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeDetailModal() {
  detailModal.classList.add('hidden');
  if (!player.isOpen && qualityModal.classList.contains('hidden')) {
    document.body.style.overflow = '';
  }
}

/* ==========================================================================
   Download Quality Picker Modal
   ========================================================================== */
function openQualityModal(item, episodeNum = null) {
  let selectedQual = state.prefs.defaultQuality || '1080p';
  const epLabel = episodeNum ? ` — Episode ${episodeNum}` : '';

  const draw = () => {
    const chosenTier = QUALITY_TIERS.find((t) => t.id === selectedQual) || QUALITY_TIERS[2];
    const estSize = Math.round(item.baseSizeMB * chosenTier.mult * (episodeNum ? 0.45 : 1));

    qualityContent.innerHTML = `
      <div class="quality-header">
        <img src="${item.heroImage}" alt="${item.title}" />
        <div>
          <h3 id="qualityModalTitle">${item.title}${epLabel}</h3>
          <p>Select video quality for offline download</p>
        </div>
      </div>

      <div class="quality-options">
        ${QUALITY_TIERS.map((q) => {
          const sz = Math.round(item.baseSizeMB * q.mult * (episodeNum ? 0.45 : 1));
          return `
            <button class="quality-opt ${q.id === selectedQual ? 'selected' : ''}" data-pick-qual="${q.id}">
              <div>
                <strong>${q.label}</strong>
                <small>${q.desc}</small>
              </div>
              <span class="quality-size">${formatBytesMB(sz)}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="quality-foot-actions">
        <button class="btn btn-download" id="confirmQueueDl">${ICONS.download} Add to Offline Queue (${formatBytesMB(estSize)})</button>
        ${item.downloadUrl ? `
          <a class="btn btn-glass btn-sm" href="${item.downloadUrl}" download="${item.id}.mp4" target="_blank" rel="noopener">
            Direct Open-License MP4 Link &#8599;
          </a>
        ` : ''}
      </div>
      <p class="quality-note">
        ${item.openFilm
          ? 'This Creative Commons film supports both MovieBaba offline playback and direct MP4 file download.'
          : 'Queued titles download into your MovieBaba Offline Library for instant ad-free preview playback.'}
      </p>
    `;

    qualityContent.querySelectorAll('[data-pick-qual]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedQual = btn.dataset.pickQual;
        draw();
      });
    });

    document.getElementById('confirmQueueDl')?.addEventListener('click', () => {
      const { already } = queueDownload({
        titleId: item.id,
        quality: selectedQual,
        sizeMB: estSize,
        episodeNum,
      });
      closeQualityModal();
      showToast(
        already ? `"${item.title}" is already ready offline!` : `Downloading "${item.title}${epLabel}" in ${selectedQual}`,
        'success'
      );
      if (currentRoute === 'downloads') renderDownloadsPage();
      else renderCurrentRoute();
    });
  };

  draw();
  qualityModal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeQualityModal() {
  qualityModal.classList.add('hidden');
  if (!player.isOpen && detailModal.classList.contains('hidden')) {
    document.body.style.overflow = '';
  }
}

/* Trigger real browser file download for a completed offline entry */
function triggerDeviceFileSave(dl) {
  const item = findItem(dl.titleId);
  if (!item) return;
  if (item.downloadUrl) {
    const a = document.createElement('a');
    a.href = item.downloadUrl;
    a.download = `${item.id}_${dl.quality}.mp4`;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Opened direct MP4 download for "${item.title}"`, 'success');
  } else {
    // Generate a clean offline manifest ticket file for preview showcase titles
    const manifest = [
      `MovieBaba Offline Ticket`,
      `========================`,
      `Title: ${item.title}${dl.episodeNum ? ` (Episode ${dl.episodeNum})` : ''}`,
      `Quality: ${dl.quality} (${formatBytesMB(dl.sizeMB)})`,
      `Year: ${item.year} | Rating: ${item.rating}/10 | Audio: ${item.audio}`,
      `Director: ${item.director}`,
      `Synopsis: ${item.synopsis}`,
      ``,
      `Note: Showcase preview titles play offline inside MovieBaba.`,
      `For real open-license MP4 downloads, try Sintel, Tears of Steel, Big Buck Bunny, or Elephants Dream.`,
    ].join('\n');
    const blob = new Blob([manifest], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.id}_${dl.quality}_moviebaba.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Saved offline ticket for "${item.title}"`, 'success');
  }
}

/* ==========================================================================
   Global Event Delegation
   ========================================================================== */
document.addEventListener('click', (e) => {
  // Close open dropdowns if clicking outside
  if (!e.target.closest('.dropdown-wrap')) {
    notifMenu.classList.add('hidden');
    profileMenu.classList.add('hidden');
  }

  // Hero thumbnail or arrow
  const heroIdxBtn = e.target.closest('[data-hero-idx]');
  if (heroIdxBtn) {
    heroIndex = Number(heroIdxBtn.dataset.heroIdx);
    updateHeroOnly();
    startHeroAutoRotate();
    return;
  }
  if (e.target.closest('#heroPrev')) {
    const heroes = getHeroItems();
    heroIndex = (heroIndex - 1 + heroes.length) % heroes.length;
    updateHeroOnly();
    startHeroAutoRotate();
    return;
  }
  if (e.target.closest('#heroNext')) {
    const heroes = getHeroItems();
    heroIndex = (heroIndex + 1) % heroes.length;
    updateHeroOnly();
    startHeroAutoRotate();
    return;
  }

  // Remove from Continue Watching
  const remCW = e.target.closest('[data-remove-cw]');
  if (remCW) {
    e.stopPropagation();
    removeContinueWatching(remCW.dataset.removeCw);
    showToast('Removed from Continue Watching');
    renderCurrentRoute();
    return;
  }

  // Play button
  const playBtn = e.target.closest('[data-play-id]');
  if (playBtn) {
    e.stopPropagation();
    const item = findItem(playBtn.dataset.playId);
    if (!item) return;
    closeDetailModal();
    const cw = state.continueWatching[item.id];
    const ep = item.episodes ? item.episodes.find((epx) => epx.num === (cw?.episodeNum || 1)) : null;
    player.open(item, { episode: ep, startTime: cw?.currentTime || 0 });
    return;
  }

  // Play specific episode
  const playEp = e.target.closest('[data-play-ep]');
  if (playEp && !e.target.closest('[data-dl-ep]')) {
    const [id, numStr] = playEp.dataset.playEp.split(':');
    const item = findItem(id);
    const ep = item?.episodes?.find((x) => x.num === Number(numStr));
    if (item && ep) {
      closeDetailModal();
      player.open(item, { episode: ep, startTime: 0 });
    }
    return;
  }

  // Download button
  const dlBtn = e.target.closest('[data-dl-id]');
  if (dlBtn) {
    e.stopPropagation();
    const item = findItem(dlBtn.dataset.dlId);
    if (item) openQualityModal(item, null);
    return;
  }
  const dlEp = e.target.closest('[data-dl-ep]');
  if (dlEp) {
    e.stopPropagation();
    const [id, numStr] = dlEp.dataset.dlEp.split(':');
    const item = findItem(id);
    if (item) openQualityModal(item, Number(numStr));
    return;
  }

  // My List toggle
  const listBtn = e.target.closest('[data-list-id]');
  if (listBtn) {
    e.stopPropagation();
    const id = listBtn.dataset.listId;
    const item = findItem(id);
    const added = toggleMyList(id);
    showToast(added ? `Added "${item?.title}" to My List` : `Removed "${item?.title}" from My List`, added ? 'success' : 'info');
    if (!detailModal.classList.contains('hidden')) openDetailModal(id);
    renderCurrentRoute();
    return;
  }

  // Download page actions
  const playOffline = e.target.closest('[data-play-offline]');
  if (playOffline) {
    const dl = state.downloads.find((d) => d.id === playOffline.dataset.playOffline);
    const item = dl ? findItem(dl.titleId) : null;
    if (item) {
      const ep = dl.episodeNum ? item.episodes?.find((x) => x.num === dl.episodeNum) : null;
      player.open(item, { episode: ep, startTime: 0, preferCanvas: !item.openFilm });
    }
    return;
  }
  const saveFile = e.target.closest('[data-save-file]');
  if (saveFile) {
    const dl = state.downloads.find((d) => d.id === saveFile.dataset.saveFile);
    if (dl) triggerDeviceFileSave(dl);
    return;
  }
  const pauseBtn = e.target.closest('[data-toggle-pause]');
  if (pauseBtn) {
    togglePauseDownload(pauseBtn.dataset.togglePause);
    renderDownloadsPage();
    return;
  }
  const remDl = e.target.closest('[data-remove-dl]');
  if (remDl) {
    removeDownload(remDl.dataset.removeDl);
    showToast('Deleted download');
    renderDownloadsPage();
    return;
  }

  // Open Detail modal
  const detailTrigger = e.target.closest('[data-open-detail]');
  if (detailTrigger) {
    notifMenu.classList.add('hidden');
    openDetailModal(detailTrigger.dataset.openDetail);
    return;
  }

  // Genre chips
  const chip = e.target.closest('[data-genre-chip]');
  if (chip) {
    selectedGenre = chip.dataset.genreChip;
    renderCurrentRoute();
    return;
  }

  // Carousel scroll buttons
  const scrollBtn = e.target.closest('[data-scroll-dir]');
  if (scrollBtn) {
    const dir = Number(scrollBtn.dataset.scrollDir);
    const track = scrollBtn.parentElement.querySelector('.carousel-track');
    track?.scrollBy({ left: dir * Math.max(420, track.clientWidth * 0.8), behavior: 'smooth' });
    return;
  }

  // Route navigation buttons
  const routeBtn = e.target.closest('[data-route]');
  if (routeBtn) {
    navigate(routeBtn.dataset.route);
    return;
  }
  const routeJump = e.target.closest('[data-route-jump]');
  if (routeJump) {
    profileMenu.classList.add('hidden');
    navigate(routeJump.dataset.routeJump);
    return;
  }

  // Profile switch
  const profItem = e.target.closest('[data-profile-id]');
  if (profItem) {
    setProfile(profItem.dataset.profileId);
    const p = getProfile();
    profileMenu.classList.add('hidden');
    renderDropdowns();
    heroIndex = 0;
    showToast(`Switched profile to ${p.name}${p.kids ? ' (Kids Safe Mode)' : ''}`);
    renderCurrentRoute();
    return;
  }

  // Open search shortcut from footer
  if (e.target.closest('[data-action="open-search"]')) {
    searchWrap.classList.add('open');
    searchInput.focus();
  }
});

// Navbar scroll state
window.addEventListener('scroll', () => {
  navbar.classList.toggle('scrolled', window.scrollY > 36);
}, { passive: true });

// Brand click
document.getElementById('brandHome').addEventListener('click', (e) => {
  e.preventDefault();
  navigate('home');
});

// Search controls
searchToggle.addEventListener('click', () => {
  searchWrap.classList.toggle('open');
  if (searchWrap.classList.contains('open')) searchInput.focus();
});
searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  searchClear.classList.toggle('hidden', !searchQuery);
  if (searchQuery.trim()) {
    currentRoute = 'search';
    renderCurrentRoute();
  } else if (currentRoute === 'search') {
    navigate('home');
  }
});
searchClear.addEventListener('click', () => {
  searchQuery = '';
  searchInput.value = '';
  searchClear.classList.add('hidden');
  searchInput.focus();
  if (currentRoute === 'search') navigate('home');
});

// Dropdown toggles
notifBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  profileMenu.classList.add('hidden');
  notifMenu.classList.toggle('hidden');
});
document.getElementById('markReadBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  markNotificationsRead();
  updateBadges();
});
profileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  notifMenu.classList.add('hidden');
  profileMenu.classList.toggle('hidden');
});

// Modals close
document.getElementById('detailClose').addEventListener('click', closeDetailModal);
detailModal.addEventListener('click', (e) => { if (e.target === detailModal) closeDetailModal(); });
document.getElementById('qualityClose').addEventListener('click', closeQualityModal);
qualityModal.addEventListener('click', (e) => { if (e.target === qualityModal) closeQualityModal(); });

// Global keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (player.isOpen) return;
  const tag = document.activeElement?.tagName;
  if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
    e.preventDefault();
    searchWrap.classList.add('open');
    searchInput.focus();
  } else if (e.key === 'Escape') {
    closeQualityModal();
    closeDetailModal();
    notifMenu.classList.add('hidden');
    profileMenu.classList.add('hidden');
  }
});

// Keep badges synced
subscribe(() => {
  updateBadges();
});

// Initialize route from hash
const initialHash = location.hash.replace('#', '');
const validRoutes = ['home', 'movies', 'series', 'trending', 'mylist', 'downloads', 'search'];
currentRoute = validRoutes.includes(initialHash) ? initialHash : 'home';

renderDropdowns();
updateBadges();
renderCurrentRoute();
