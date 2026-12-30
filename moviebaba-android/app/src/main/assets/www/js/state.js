// Persistent State Store for MovieBaba (localStorage-backed)
import { CATALOG, PROFILES } from './data.js';

const STORAGE_KEY = 'moviebaba_state_v1';

const DEFAULT_STATE = {
  profileId: 'ritesh',
  myList: ['cosmos_odyssey', 'sintel', 'monsoon_noir'],
  continueWatching: {
    sintel: { progress: 0.34, currentTime: 306, duration: 900, updatedAt: Date.now() - 3600000 },
    monsoon_noir: { progress: 0.62, currentTime: 1820, duration: 2940, updatedAt: Date.now() - 7200000, episodeNum: 1 },
    cosmos_odyssey: { progress: 0.18, currentTime: 1015, duration: 5640, updatedAt: Date.now() - 10800000 },
  },
  // Each download: { id, titleId, episodeNum?, quality, sizeMB, progress (0-100), status: 'downloading'|'paused'|'completed', addedAt }
  downloads: [
    {
      id: 'dl_sintel_1080p',
      titleId: 'sintel',
      episodeNum: null,
      quality: '1080p',
      sizeMB: 420,
      progress: 100,
      status: 'completed',
      addedAt: Date.now() - 86400000,
    },
    {
      id: 'dl_cosmos_odyssey_4K',
      titleId: 'cosmos_odyssey',
      episodeNum: null,
      quality: '4K',
      sizeMB: 4512,
      progress: 100,
      status: 'completed',
      addedAt: Date.now() - 43200000,
    },
  ],
  prefs: {
    wifiOnly: true,
    defaultQuality: '1080p',
    autoPlayNext: true,
    storageQuotaGB: 25,
  },
  notificationsRead: false,
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      prefs: { ...DEFAULT_STATE.prefs, ...(parsed.prefs || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export const state = loadState();
const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((fn) => fn(state));
}

export function getProfile() {
  return PROFILES.find((p) => p.id === state.profileId) || PROFILES[0];
}

export function setProfile(id) {
  state.profileId = id;
  emit();
}

export function getCatalogForProfile() {
  const profile = getProfile();
  if (profile.kids) return CATALOG.filter((item) => item.kidsSafe);
  return CATALOG;
}

export function toggleMyList(titleId) {
  const idx = state.myList.indexOf(titleId);
  const added = idx === -1;
  if (added) {
    state.myList.unshift(titleId);
  } else {
    state.myList.splice(idx, 1);
  }
  emit();
  return added;
}

export function isInMyList(titleId) {
  return state.myList.includes(titleId);
}

export function updateWatchProgress(titleId, currentTime, duration, episodeNum = null) {
  if (!duration || duration <= 0) return;
  const progress = Math.max(0, Math.min(1, currentTime / duration));
  if (progress > 0.96) {
    delete state.continueWatching[titleId];
  } else if (currentTime > 3) {
    state.continueWatching[titleId] = {
      progress,
      currentTime,
      duration,
      episodeNum,
      updatedAt: Date.now(),
    };
  }
  emit();
}

export function removeContinueWatching(titleId) {
  delete state.continueWatching[titleId];
  emit();
}

export function isDownloaded(titleId) {
  return state.downloads.some((d) => d.titleId === titleId && d.status === 'completed');
}

export function getDownloadForTitle(titleId) {
  return state.downloads.find((d) => d.titleId === titleId);
}

export function queueDownload({ titleId, quality, sizeMB, episodeNum = null }) {
  const key = `dl_${titleId}_${episodeNum ?? 'movie'}_${quality}`;
  const existing = state.downloads.find(
    (d) => d.titleId === titleId && (d.episodeNum ?? null) === (episodeNum ?? null)
  );
  if (existing) {
    if (existing.status === 'paused') existing.status = 'downloading';
    existing.quality = quality;
    existing.sizeMB = sizeMB;
    emit();
    return { record: existing, already: existing.status === 'completed' };
  }
  const record = {
    id: key,
    titleId,
    episodeNum,
    quality,
    sizeMB,
    progress: 0,
    status: 'downloading',
    addedAt: Date.now(),
  };
  state.downloads.unshift(record);
  emit();
  return { record, already: false };
}

export function togglePauseDownload(dlId) {
  const d = state.downloads.find((x) => x.id === dlId);
  if (!d || d.status === 'completed') return;
  d.status = d.status === 'paused' ? 'downloading' : 'paused';
  emit();
}

export function removeDownload(dlId) {
  state.downloads = state.downloads.filter((x) => x.id !== dlId);
  emit();
}

export function clearCompletedDownloads() {
  state.downloads = state.downloads.filter((x) => x.status !== 'completed');
  emit();
}

export function getUsedStorageMB() {
  return state.downloads.reduce((acc, d) => acc + d.sizeMB * (d.progress / 100), 0);
}

export function updatePrefs(patch) {
  state.prefs = { ...state.prefs, ...patch };
  emit();
}

export function markNotificationsRead() {
  state.notificationsRead = true;
  emit();
}

export function formatBytesMB(mb) {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
