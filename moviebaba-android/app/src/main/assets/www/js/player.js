// Custom Full-Screen Cinema Video Player with Automatic Offline Canvas Cinema Fallback
import { formatTime, updateWatchProgress } from './state.js';

export class CinemaPlayer {
  constructor({ onOpenDownload, onNotify }) {
    this.onOpenDownload = onOpenDownload;
    this.onNotify = onNotify;

    this.overlay = document.getElementById('playerOverlay');
    this.stage = document.getElementById('playerStage');
    this.video = document.getElementById('videoEl');
    this.canvas = document.getElementById('cinemaCanvas');
    this.ctx = this.canvas.getContext('2d');

    this.titleEl = document.getElementById('playerTitle');
    this.subEl = document.getElementById('playerSubtitle');
    this.modePill = document.getElementById('streamModePill');
    this.sourceToggleBtn = document.getElementById('playerSourceToggle');
    this.captionsEl = document.getElementById('playerCaptions');
    this.skipIntroBtn = document.getElementById('skipIntroBtn');
    this.nextEpBtn = document.getElementById('nextEpBtn');
    this.loader = document.getElementById('playerLoader');
    this.loaderText = document.getElementById('playerLoaderText');
    this.pulseEl = document.getElementById('playerPulse');

    this.progressTrack = document.getElementById('progressTrack');
    this.progressFilled = document.getElementById('progressFilled');
    this.progressBuffered = document.getElementById('progressBuffered');
    this.progressThumb = document.getElementById('progressThumb');
    this.progressTooltip = document.getElementById('progressTooltip');

    this.playBtn = document.getElementById('playPauseBtn');
    this.playIcon = document.getElementById('playIcon');
    this.pauseIcon = document.getElementById('pauseIcon');
    this.rewindBtn = document.getElementById('rewindBtn');
    this.forwardBtn = document.getElementById('forwardBtn');
    this.muteBtn = document.getElementById('muteBtn');
    this.volHighIcon = document.getElementById('volHighIcon');
    this.volMuteIcon = document.getElementById('volMuteIcon');
    this.volumeSlider = document.getElementById('volumeSlider');
    this.currentTimeEl = document.getElementById('currentTime');
    this.durationTimeEl = document.getElementById('durationTime');
    this.captionBtn = document.getElementById('captionBtn');
    this.speedSelect = document.getElementById('speedSelect');
    this.qualitySelect = document.getElementById('qualitySelect');
    this.fullscreenBtn = document.getElementById('fullscreenBtn');
    this.downloadBtn = document.getElementById('playerDownloadBtn');
    this.closeBtn = document.getElementById('playerClose');

    this.isOpen = false;
    this.item = null;
    this.episode = null;
    this.mode = 'video'; // 'video' | 'canvas'
    this.captionsOn = true;
    this.isPlaying = false;
    this.isMuted = false;
    this.hideTimer = null;
    this.fallbackTimer = null;
    this.saveTicker = 0;

    // Canvas fallback state
    this.simTime = 0;
    this.simDuration = 60;
    this.rafId = null;
    this.lastFrame = 0;
    this.bgImage = null;
    this.particles = [];

    this._bindEvents();
  }

  _bindEvents() {
    this.closeBtn.addEventListener('click', () => this.close());
    this.playBtn.addEventListener('click', (e) => { e.stopPropagation(); this.togglePlay(); });
    this.rewindBtn.addEventListener('click', (e) => { e.stopPropagation(); this.seekRelative(-10); });
    this.forwardBtn.addEventListener('click', (e) => { e.stopPropagation(); this.seekRelative(10); });
    this.muteBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleMute(); });
    this.volumeSlider.addEventListener('input', (e) => {
      this.video.volume = parseFloat(e.target.value);
      this.isMuted = this.video.volume === 0;
      this.video.muted = this.isMuted;
      this._syncVolumeUI();
    });
    this.captionBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.captionsOn = !this.captionsOn;
      this.captionBtn.classList.toggle('active', this.captionsOn);
      this._updateCaption();
    });
    this.captionBtn.classList.add('active');

    this.speedSelect.addEventListener('change', (e) => {
      this.video.playbackRate = parseFloat(e.target.value);
      this.onNotify(`Playback speed: ${e.target.value}x`);
    });
    this.qualitySelect.addEventListener('change', (e) => {
      this.onNotify(`Streaming quality set to ${e.target.value}`);
    });
    this.fullscreenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleFullscreen();
    });
    this.downloadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.item) this.onOpenDownload(this.item, this.episode?.num ?? null);
    });
    this.sourceToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.mode === 'video') {
        this._activateCanvasMode('Cinema Preview');
      } else {
        this._activateVideoMode();
      }
    });
    this.skipIntroBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.seekTo(16);
      this.skipIntroBtn.classList.add('hidden');
      this.onNotify('Intro skipped');
    });
    this.nextEpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._playNextEpisode();
    });

    // Click stage to toggle play/pause
    this.stage.addEventListener('click', (e) => {
      if (e.target === this.video || e.target === this.canvas) {
        this.togglePlay();
      }
    });
    this.stage.addEventListener('mousemove', () => this._revealControls());

    // Timeline seek
    const seekFromPointer = (clientX) => {
      const rect = this.progressTrack.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const dur = this._getDuration();
      if (dur > 0) this.seekTo(frac * dur);
    };
    this.progressTrack.addEventListener('click', (e) => {
      e.stopPropagation();
      seekFromPointer(e.clientX);
    });
    this.progressTrack.addEventListener('mousemove', (e) => {
      const rect = this.progressTrack.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const dur = this._getDuration();
      this.progressTooltip.textContent = formatTime(frac * dur);
      this.progressTooltip.style.left = `${frac * 100}%`;
      this.progressTooltip.classList.remove('hidden');
    });
    this.progressTrack.addEventListener('mouseleave', () => {
      this.progressTooltip.classList.add('hidden');
    });

    // Video element events
    this.video.addEventListener('loadedmetadata', () => {
      clearTimeout(this.fallbackTimer);
      this.loader.classList.add('hidden');
      if (this.pendingStartTime > 0 && this.pendingStartTime < this.video.duration - 10) {
        this.video.currentTime = this.pendingStartTime;
        this.pendingStartTime = 0;
      }
      this.durationTimeEl.textContent = formatTime(this.video.duration);
    });
    this.video.addEventListener('canplay', () => {
      clearTimeout(this.fallbackTimer);
      this.loader.classList.add('hidden');
    });
    this.video.addEventListener('waiting', () => {
      if (this.mode === 'video' && this.isPlaying) this.loader.classList.remove('hidden');
    });
    this.video.addEventListener('playing', () => {
      this.loader.classList.add('hidden');
      this.isPlaying = true;
      this._syncPlayUI();
    });
    this.video.addEventListener('pause', () => {
      if (this.mode === 'video') {
        this.isPlaying = false;
        this._syncPlayUI();
      }
    });
    this.video.addEventListener('timeupdate', () => {
      if (this.mode !== 'video') return;
      this._updateProgressUI(this.video.currentTime, this.video.duration || 0);
      if (this.video.buffered.length > 0 && this.video.duration > 0) {
        const end = this.video.buffered.end(this.video.buffered.length - 1);
        this.progressBuffered.style.width = `${(end / this.video.duration) * 100}%`;
      }
      this._maybePersist(this.video.currentTime, this.video.duration);
    });
    this.video.addEventListener('error', () => {
      if (this.isOpen && this.mode === 'video') {
        this._activateCanvasMode('Offline HD Cinema');
      }
    });
    this.video.addEventListener('ended', () => {
      this._handleEnded();
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.seekRelative(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.seekRelative(10);
      } else if (e.key.toLowerCase() === 'm') {
        this.toggleMute();
      } else if (e.key.toLowerCase() === 'c') {
        this.captionBtn.click();
      } else if (e.key.toLowerCase() === 'f') {
        this.toggleFullscreen();
      } else if (e.key === 'Escape') {
        this.close();
      }
    });
  }

  open(item, { episode = null, startTime = 0, preferCanvas = false } = {}) {
    this.item = item;
    this.episode = episode;
    this.isOpen = true;
    this.pendingStartTime = startTime || 0;
    this.simTime = Math.min(this.simDuration - 8, startTime > 60 ? startTime % 45 : startTime || 0);
    this.saveTicker = 0;

    this.overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    this.titleEl.textContent = episode
      ? `${item.title} — E${episode.num}: ${episode.title}`
      : item.title;
    this.subEl.textContent = `${item.year} · ${item.quality} · ${item.audio}${item.openFilm ? ' · Open License Film' : ''}`;

    this.volumeSlider.value = this.video.volume || 0.85;
    this.speedSelect.value = '1';
    this.video.playbackRate = 1;
    this.captionsEl.classList.add('hidden');
    this.nextEpBtn.classList.add('hidden');
    this.skipIntroBtn.classList.add('hidden');

    // Prepare artwork image for Canvas fallback engine
    this.bgImage = new Image();
    this.bgImage.src = item.heroImage;
    this._seedParticles(item.theme?.mood || 'space');

    if (preferCanvas || !navigator.onLine) {
      this._activateCanvasMode('Offline HD Cinema');
    } else {
      this._activateVideoMode();
    }
    this._revealControls();
  }

  close() {
    if (!this.isOpen) return;
    const dur = this._getDuration();
    const cur = this._getCurrentTime();
    if (this.item && dur > 0) {
      updateWatchProgress(this.item.id, cur, dur, this.episode?.num ?? null);
    }

    this.isOpen = false;
    this.isPlaying = false;
    clearTimeout(this.fallbackTimer);
    clearTimeout(this.hideTimer);
    cancelAnimationFrame(this.rafId);

    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    this.overlay.classList.add('hidden');
    document.body.style.overflow = '';
  }

  _activateVideoMode() {
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.fallbackTimer);
    this.mode = 'video';
    this.canvas.classList.add('hidden');
    this.video.classList.remove('hidden');
    this.loader.classList.remove('hidden');
    this.loaderText.textContent = 'Connecting to HD stream…';
    this.modePill.textContent = this.item.openFilm ? 'REAL MP4 STREAM' : 'HD STREAM';
    this.sourceToggleBtn.textContent = 'Cinema Mode';

    this.video.src = this.item.streamUrl;
    this.video.load();
    this.video.play().then(() => {
      this.isPlaying = true;
      this._syncPlayUI();
    }).catch(() => {
      // Autoplay blocked or unreachable stream -> graceful fallback to Canvas cinema
      if (this.isOpen && this.mode === 'video') {
        this._activateCanvasMode('Cinema Preview');
      }
    });

    // If network hangs > 5s (e.g. offline sandbox), switch smoothly to Canvas cinema
    this.fallbackTimer = setTimeout(() => {
      if (this.isOpen && this.mode === 'video' && this.video.readyState < 2) {
        this._activateCanvasMode('Offline HD Cinema');
      }
    }, 5000);
  }

  _activateCanvasMode(label) {
    clearTimeout(this.fallbackTimer);
    this.mode = 'canvas';
    this.video.pause();
    this.video.classList.add('hidden');
    this.canvas.classList.remove('hidden');
    this.loader.classList.add('hidden');
    this.modePill.textContent = label;
    this.sourceToggleBtn.textContent = 'Try Stream';
    this.durationTimeEl.textContent = formatTime(this.simDuration);
    this.progressBuffered.style.width = '100%';
    this.isPlaying = true;
    this._syncPlayUI();

    this.lastFrame = performance.now();
    const tick = (now) => {
      if (!this.isOpen || this.mode !== 'canvas') return;
      const dt = Math.min(0.08, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      if (this.isPlaying) {
        const speed = parseFloat(this.speedSelect.value || '1');
        this.simTime += dt * speed;
        if (this.simTime >= this.simDuration) {
          this.simTime = this.simDuration;
          this._handleEnded();
        }
      }
      this._renderCanvasFrame(dt);
      this._updateProgressUI(this.simTime, this.simDuration);
      this._maybePersist(this.simTime, this.simDuration);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _seedParticles(mood) {
    const count = mood === 'rain' ? 110 : mood === 'speed' ? 42 : 75;
    this.particles = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: mood === 'rain' ? 14 + Math.random() * 20 : 1 + Math.random() * 3,
      speed: mood === 'rain' ? 0.9 + Math.random() * 0.8 : mood === 'speed' ? 0.8 + Math.random() * 1.4 : 0.03 + Math.random() * 0.09,
      alpha: 0.25 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  _renderCanvasFrame(dt) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;
    const t = this.simTime;
    const theme = this.item.theme || { primary: '#2f80ff', secondary: '#38bdf8', accent: '#ff2a55', mood: 'space' };

    ctx.fillStyle = '#03050c';
    ctx.fillRect(0, 0, w, h);

    // Smooth Ken Burns cinematic camera pan over movie backdrop
    if (this.bgImage && this.bgImage.complete && this.bgImage.naturalWidth > 0) {
      const zoom = 1.06 + Math.sin(t * 0.14) * 0.04 + (t / this.simDuration) * 0.06;
      const panX = Math.sin(t * 0.11) * 28;
      const panY = Math.cos(t * 0.09) * 12;
      const imgAspect = this.bgImage.naturalWidth / this.bgImage.naturalHeight;
      const canvasAspect = w / h;
      let drawW = w * zoom;
      let drawH = h * zoom;
      if (imgAspect > canvasAspect) {
        drawW = drawH * imgAspect;
      } else {
        drawH = drawW / imgAspect;
      }
      ctx.save();
      ctx.drawImage(this.bgImage, (w - drawW) / 2 + panX, (h - drawH) / 2 + panY, drawW, drawH);
      ctx.restore();
    }

    // Dynamic atmospheric lighting wash
    const grad = ctx.createRadialGradient(
      w * (0.5 + Math.sin(t * 0.35) * 0.2),
      h * (0.42 + Math.cos(t * 0.25) * 0.12),
      40,
      w * 0.5,
      h * 0.5,
      w * 0.72
    );
    grad.addColorStop(0, `${theme.primary}28`);
    grad.addColorStop(0.55, `${theme.secondary}14`);
    grad.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Animated mood particles (rain / embers / stars / speed streaks / aurora motes)
    ctx.save();
    for (const p of this.particles) {
      if (this.isPlaying) {
        if (theme.mood === 'rain') {
          p.y += p.speed * dt;
          p.x -= 0.14 * dt;
        } else if (theme.mood === 'embers') {
          p.y -= p.speed * dt * 1.4;
          p.x += Math.sin(t * 1.5 + p.phase) * 0.02 * dt;
        } else if (theme.mood === 'speed') {
          p.x -= p.speed * dt * 1.4;
        } else {
          p.x += Math.cos(p.phase + t * 0.4) * 0.015 * dt;
          p.y -= p.speed * dt * 0.35;
        }
        if (p.y > 1.05) p.y = -0.05;
        if (p.y < -0.05) p.y = 1.05;
        if (p.x > 1.05) p.x = -0.05;
        if (p.x < -0.05) p.x = 1.05;
      }
      const px = p.x * w;
      const py = p.y * h;
      if (theme.mood === 'rain') {
        ctx.strokeStyle = `rgba(210, 232, 255, ${p.alpha * 0.42})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - 6, py + p.size);
        ctx.stroke();
      } else if (theme.mood === 'speed') {
        ctx.strokeStyle = p.alpha > 0.55 ? `rgba(255,42,85,${p.alpha * 0.55})` : `rgba(56,189,248,${p.alpha * 0.45})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 95, py);
        ctx.stroke();
      } else if (theme.mood === 'embers') {
        ctx.fillStyle = `rgba(255, 190, 95, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(225, 244, 255, ${p.alpha * (0.65 + 0.35 * Math.sin(t * 2 + p.phase))})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Opening title card fade (first 4.5s)
    if (t < 4.5) {
      const alpha = t < 1 ? t : t > 3.5 ? (4.5 - t) : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 18px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText('A MOVIEBABA PRESENTATION', w / 2, h / 2 - 46);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 72px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 24;
      ctx.fillText(this.item.title.toUpperCase(), w / 2, h / 2 + 22);
      ctx.font = '500 22px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText(this.item.tagline || '', w / 2, h / 2 + 64);
      ctx.restore();
    }

    // Cinema aspect letterbox bars
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, 46);
    ctx.fillRect(0, h - 46, w, 46);
  }

  _getCurrentTime() {
    return this.mode === 'video' ? (this.video.currentTime || 0) : this.simTime;
  }

  _getDuration() {
    return this.mode === 'video' ? (this.video.duration || 0) : this.simDuration;
  }

  togglePlay() {
    if (this.mode === 'video') {
      if (this.video.paused) {
        this.video.play().catch(() => {});
        this.isPlaying = true;
      } else {
        this.video.pause();
        this.isPlaying = false;
      }
    } else {
      if (this.simTime >= this.simDuration) this.simTime = 0;
      this.isPlaying = !this.isPlaying;
    }
    this._syncPlayUI();
    this._flashPulse(this.isPlaying ? 'play' : 'pause');
    this._revealControls();
  }

  seekTo(sec) {
    const dur = this._getDuration();
    const target = Math.max(0, Math.min(dur || sec, sec));
    if (this.mode === 'video') {
      this.video.currentTime = target;
    } else {
      this.simTime = target;
    }
    this._updateProgressUI(target, dur);
    this._revealControls();
  }

  seekRelative(delta) {
    this.seekTo(this._getCurrentTime() + delta);
    this._flashPulse(delta > 0 ? 'fwd' : 'back');
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    this.video.muted = this.isMuted;
    this._syncVolumeUI();
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      this.overlay.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  _syncPlayUI() {
    this.playIcon.classList.toggle('hidden', this.isPlaying);
    this.pauseIcon.classList.toggle('hidden', !this.isPlaying);
  }

  _syncVolumeUI() {
    const muted = this.isMuted || this.video.volume === 0;
    this.volHighIcon.classList.toggle('hidden', muted);
    this.volMuteIcon.classList.toggle('hidden', !muted);
  }

  _updateProgressUI(cur, dur) {
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    this.progressFilled.style.width = `${pct}%`;
    this.progressThumb.style.left = `${pct}%`;
    this.currentTimeEl.textContent = formatTime(cur);
    if (dur > 0) this.durationTimeEl.textContent = formatTime(dur);

    // Skip intro chip between 3s and 15s
    const showSkip = cur >= 3 && cur <= 15 && dur > 25;
    this.skipIntroBtn.classList.toggle('hidden', !showSkip);

    // Next episode button near end for series
    const hasNextEp = this.item?.episodes && this.episode && this.episode.num < this.item.episodes.length;
    this.nextEpBtn.classList.toggle('hidden', !(hasNextEp && dur > 0 && dur - cur < 12));

    this._updateCaption(cur);
  }

  _updateCaption(cur = this._getCurrentTime()) {
    if (!this.captionsOn || !this.item?.captions?.length) {
      this.captionsEl.classList.add('hidden');
      return;
    }
    const cues = this.item.captions;
    let active = null;
    const loopT = this.mode === 'video' ? cur : cur;
    for (let i = 0; i < cues.length; i++) {
      const start = cues[i].t;
      const end = cues[i + 1] ? cues[i + 1].t : start + 7;
      if (loopT >= start && loopT < end) {
        active = cues[i];
        break;
      }
    }
    if (active) {
      this.captionsEl.textContent = active.text;
      this.captionsEl.classList.remove('hidden');
    } else {
      this.captionsEl.classList.add('hidden');
    }
  }

  _maybePersist(cur, dur) {
    this.saveTicker++;
    if (this.saveTicker % 24 === 0 && this.item && dur > 0) {
      updateWatchProgress(this.item.id, cur, dur, this.episode?.num ?? null);
    }
  }

  _handleEnded() {
    this.isPlaying = false;
    this._syncPlayUI();
    if (this.item?.episodes && this.episode && this.episode.num < this.item.episodes.length) {
      this.nextEpBtn.classList.remove('hidden');
    }
  }

  _playNextEpisode() {
    if (!this.item?.episodes || !this.episode) return;
    const next = this.item.episodes.find((ep) => ep.num === this.episode.num + 1);
    if (next) {
      this.open(this.item, { episode: next, startTime: 0, preferCanvas: this.mode === 'canvas' });
    }
  }

  _flashPulse(kind) {
    const svgMap = {
      play: '<svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
      pause: '<svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
      fwd: '<span style="font-weight:900;font-size:1.1rem">+10s</span>',
      back: '<span style="font-weight:900;font-size:1.1rem">-10s</span>',
    };
    this.pulseEl.innerHTML = svgMap[kind] || '';
    this.pulseEl.classList.remove('hidden');
    void this.pulseEl.offsetWidth;
    this.pulseEl.style.animation = 'none';
    void this.pulseEl.offsetWidth;
    this.pulseEl.style.animation = '';
  }

  _revealControls() {
    this.stage.classList.remove('hide-ui');
    clearTimeout(this.hideTimer);
    if (this.isPlaying) {
      this.hideTimer = setTimeout(() => {
        if (this.isOpen && this.isPlaying) this.stage.classList.add('hide-ui');
      }, 3200);
    }
  }
}
