/* CourtSide Soundboard — local-first progressive web app */
'use strict';

const APP_VERSION = '2.4.4';
const DB_NAME = 'courtside-soundboard-db';
const DB_VERSION = 1;
const STANDARD_BUTTONS = 40;
const MAX_PLAYLIST_TRACKS = 500;
const LONG_AUDIO_LIST_THRESHOLD_SECONDS = 30 * 60;
const DEFAULT_PAD_PALETTE = ['#b8e63f','#f4df38','#4d9bea','#53d96b','#f2a83b','#50cbd5','#a7df42','#e45f73','#75b9f1','#b9e34a','#f0d54e','#70d66b'];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
const clone = (value) => JSON.parse(JSON.stringify(value));
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const formatTime = (seconds = 0) => {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
};
const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
const hexToRgba = (hex, alpha = 1) => {
  const clean = String(hex || '#334b63').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((x) => x + x).join('') : clean;
  const num = parseInt(full, 16);
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
};

let db;
let state;
let audioContext;
let masterGain;
let players = new Map();
let tempButtons = new Map();
let suppressPadClick = false;
let editMode = false;
let deferredInstallPrompt = null;
let activeTrackFilter = 'all';
let currentView = 'board';
let audioUrls = new Map();
let activeModalCleanup = null;
// Channels currently being faded by the global FADE OUT command.
let fadeAllPending = new Set();

function defaultButton(slot) {
  return {
    id: uid('pad'), slot, label: '', sourceType: '', sourceId: '', borderColor: '#405a73',
    enabled: true, tracked: true, usedCount: 0, lastUsed: null, repeat: false,
    shuffle: false, continuous: false, fadeOnStop: true, stopFade: 0.65,
    preventReclick: true, reclickDelay: 850, custom: false, size: 'normal', gain: 1
  };
}
function freshState() {
  const buttons = Array.from({length: STANDARD_BUTTONS}, (_, i) => defaultButton(i + 1));
  return {
    version: 1,
    activePresetId: '',
    presets: [{
      id: uid('preset'), name: 'Principale', titleColor: '#f2f5f8', theme: '#182838',
      background: 'court', logoData: '', enabled: true, buttons
    }],
    tracks: [], playlists: [], queue: [],
    settings: {
      masterVolume: 100, muted: false, defaultFade: 1.8, stopFade: 0.65,
      preventReclick: true, reclickDelay: 850, notes: '',
      buttonTransparency: 100, pluginTransparency: 100,
      plugins: {meter: false, browser: false, notes: true, image: false, gain: false},
      migrations: {},
      browserUrl: 'https://www.fivb.com/', customImage: '',
      librarySort: 'title'
    }
  };
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB non disponibile su questo browser.'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta');
      if (!database.objectStoreNames.contains('audio')) database.createObjectStore('audio');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Impossibile aprire archivio locale.'));
  });
}
function dbRequest(storeName, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let req;
    try { req = action(store); } catch (error) { reject(error); return; }
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || tx.error);
  });
}
const dbGet = (store, key) => dbRequest(store, 'readonly', (s) => s.get(key));
const dbPut = (store, value, key) => dbRequest(store, 'readwrite', (s) => s.put(value, key));
const dbDelete = (store, key) => dbRequest(store, 'readwrite', (s) => s.delete(key));

async function persist() {
  try { await dbPut('meta', state, 'state'); }
  catch (error) { toast(`Salvataggio non riuscito: ${error.message}`, 'error'); }
}
function activePreset() {
  return state.presets.find((p) => p.id === state.activePresetId) || state.presets[0];
}
function allButtons() { return activePreset()?.buttons || []; }
function getTrack(id) { return state.tracks.find((track) => track.id === id); }
function getPlaylist(id) { return state.playlists.find((playlist) => playlist.id === id); }
function getButton(id) { return activePreset()?.buttons.find((button) => button.id === id) || state.presets.flatMap((preset) => preset.buttons || []).find((button) => button.id === id) || tempButtons.get(id); }
function normalizeHexColor(value, fallback = '#405a73') {
  let color = String(value || '').trim();
  if (/^#[0-9a-f]{3}$/i.test(color)) color = `#${color.slice(1).split('').map((part) => part + part).join('')}`;
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : fallback;
}
function getPadDisplayColor(button, groupIndex = 0) {
  const rawBorder = String(button?.borderColor || '#405a73').trim();
  const usesDefaultTheme = !button?.borderColor || ['#405a73','#182838','#000000','#000'].includes(rawBorder.toLowerCase());
  return usesDefaultTheme
    ? DEFAULT_PAD_PALETTE[((Math.max(1, Number(button?.slot || groupIndex + 1)) - 1) % DEFAULT_PAD_PALETTE.length)]
    : normalizeHexColor(rawBorder);
}
function isConfiguredPadForPalette(button) {
  if (button?.sourceType === 'track') return Boolean(getTrack(button.sourceId));
  if (button?.sourceType === 'playlist') {
    const playlist = getPlaylist(button.sourceId);
    return Boolean(playlist && (playlist.trackIds || []).length);
  }
  return false;
}
function getConfiguredPadColors() {
  const colors = [];
  const addGroupColors = (pads) => pads.forEach((button, index) => colors.push(getPadDisplayColor(button, index)));
  (state?.presets || []).forEach((preset) => {
    const configured = (preset.buttons || []).filter(isConfiguredPadForPalette);
    addGroupColors(configured.filter((button) => !isListLikePad(button)));
    addGroupColors(configured.filter((button) => isListLikePad(button)));
  });
  return [...new Set(colors.map((color) => normalizeHexColor(color)))];
}
function getButtonDisplayColor(button) {
  const preset = state?.presets?.find((item) => (item.buttons || []).some((pad) => pad.id === button.id));
  if (!preset) return getPadDisplayColor(button, 0);
  const configured = (preset.buttons || []).filter(isConfiguredPadForPalette);
  const group = configured.filter((pad) => isListLikePad(pad) === isListLikePad(button));
  const index = group.findIndex((pad) => pad.id === button.id);
  return getPadDisplayColor(button, index >= 0 ? index : Math.max(0, Number(button.slot || 1) - 1));
}
// A single audio file longer than 30 minutes is shown and ordered in the LIST group.
// The underlying source remains a single file, so playback and editing stay intact.
function isListLikePad(button) {
  if (!button) return false;
  if (button.sourceType === 'playlist') return true;
  if (button.sourceType !== 'track') return false;
  const track = getTrack(button.sourceId);
  return Number(track?.duration || 0) > LONG_AUDIO_LIST_THRESHOLD_SECONDS;
}
function isPositionedPad(button) {
  return isConfiguredPadForPalette(button) || Boolean(button?.custom && !button.sourceId);
}
function padGridGroup(button) { return isListLikePad(button) ? 'lists' : 'tracks'; }
function getPadGridColumns() {
  return window.matchMedia?.('(max-width: 560px)').matches ? 3 : 7;
}
function firstFreeGridPosition(preset, groupName) {
  const used = new Set((preset?.buttons || [])
    .filter((button) => isPositionedPad(button) && padGridGroup(button) === groupName)
    .map((button) => Number(button.gridPosition))
    .filter((position) => Number.isInteger(position) && position >= 0));
  let position = 0;
  while (used.has(position)) position += 1;
  return position;
}
function ensurePresetGridPositions(preset) {
  if (!preset || !Array.isArray(preset.buttons)) return false;
  let changed = false;
  for (const groupName of ['tracks', 'lists']) {
    const members = preset.buttons.filter((button) => isPositionedPad(button) && padGridGroup(button) === groupName);
    const used = new Set();
    for (const button of members) {
      const current = button.gridPosition === null || button.gridPosition === '' ? NaN : Number(button.gridPosition);
      if (Number.isInteger(current) && current >= 0 && !used.has(current)) {
        used.add(current);
        continue;
      }
      let next = 0;
      while (used.has(next)) next += 1;
      if (button.gridPosition !== next) {
        button.gridPosition = next;
        changed = true;
      }
      used.add(next);
    }
  }
  return changed;
}
function sortPresetButtonsByType(preset) {
  if (!preset || !Array.isArray(preset.buttons)) return false;
  let changed = ensurePresetGridPositions(preset);
  const before = preset.buttons;
  const positionOf = (button) => Number.isInteger(Number(button.gridPosition)) ? Number(button.gridPosition) : Number.MAX_SAFE_INTEGER;
  const ordered = [
    ...before.filter((button) => !isListLikePad(button)).sort((a, b) => positionOf(a) - positionOf(b)),
    ...before.filter((button) => isListLikePad(button)).sort((a, b) => positionOf(a) - positionOf(b))
  ];
  if (ordered.some((button, index) => button.id !== before[index]?.id)) {
    preset.buttons = ordered;
    changed = true;
  }
  return changed;
}
async function movePadToGridPosition(sourceId, targetGroup, targetPosition) {
  const preset = activePreset();
  if (!preset) return false;
  ensurePresetGridPositions(preset);
  const source = preset.buttons.find((button) => button.id === sourceId);
  const position = Number(targetPosition);
  if (!source || !Number.isInteger(position) || position < 0) return false;

  const sourceGroup = padGridGroup(source);
  if (sourceGroup !== targetGroup) {
    toast('I tasti BRANO e LIST restano nel rispettivo riquadro.', 'error');
    return false;
  }
  const sourcePosition = Number(source.gridPosition);
  if (sourcePosition === position) return false;

  const groupMembers = preset.buttons.filter((button) => isPositionedPad(button) && padGridGroup(button) === sourceGroup);
  const occupant = groupMembers.find((button) => button.id !== sourceId && Number(button.gridPosition) === position);
  if (occupant) occupant.gridPosition = sourcePosition; // Occupied cell: swap only these two pads.
  source.gridPosition = position; // Empty cell: move only the dragged pad; leave every other pad fixed.

  // Keep the data array grouped for existing library/editor routines, but never
  // renumber slots or compact the stored grid positions.
  preset.buttons = [
    ...preset.buttons.filter((button) => !isListLikePad(button)),
    ...preset.buttons.filter((button) => isListLikePad(button))
  ];
  await persist();
  renderBoard();
  return true;
}

function presetContainingButton(buttonId) {
  return state.presets.find((preset) => (preset.buttons || []).some((button) => button.id === buttonId));
}
function applyButtonEditorForm(button, modal) {
  const type = $('#edit-pad-type', modal).value;
  const sourceId = type === 'track' ? $('#edit-pad-track', modal).value : type === 'playlist' ? $('#edit-pad-playlist', modal).value : '';
  if (type && !sourceId) {
    toast('Seleziona una traccia o una playlist.', 'error');
    return false;
  }
  button.label = $('#edit-pad-label', modal).value.trim();
  button.sourceType = type;
  button.sourceId = sourceId;
  button.borderColor = $('#edit-pad-color', modal).value;
  button.size = $('#edit-pad-size', modal).value;
  button.gain = Math.max(0, Math.min(2, Number($('#edit-pad-gain', modal)?.value ?? 100) / 100));
  button.stopFade = Math.max(0, Number($('#edit-pad-stop-fade', modal).value) || 0);
  button.enabled = $('#edit-pad-enabled', modal).checked;
  button.repeat = $('#edit-pad-repeat', modal).checked;
  button.shuffle = $('#edit-pad-shuffle', modal).checked;
  button.continuous = $('#edit-pad-continuous', modal).checked;
  button.fadeOnStop = $('#edit-pad-fade-stop', modal).checked;
  button.preventReclick = $('#edit-pad-prevent', modal).checked;
  button.reclickDelay = Math.max(0, Math.min(5000, Number($('#edit-pad-delay', modal).value) || 0));
  return true;
}
async function deletePad(buttonId) {
  const preset = presetContainingButton(buttonId);
  const button = preset?.buttons.find((item) => item.id === buttonId);
  if (!preset || !button) return;
  const title = button.label || (button.sourceType === 'playlist' ? getPlaylist(button.sourceId)?.name : getTrack(button.sourceId)?.title) || `Pad ${button.slot || ''}`;
  if (!await confirmDialog('Eliminare questo tasto?', `Verrà eliminato il pulsante “${title}” dal preset. I brani e le playlist associati resteranno nella libreria.`)) return;
  const channel = players.get(buttonId);
  if (channel) stopChannel(channel, 0);
  preset.buttons = preset.buttons.filter((item) => item.id !== buttonId);
  state.queue = state.queue.filter((item) => item.buttonId !== buttonId);
  await persist();
  closeModal();
  renderAll();
  toast('Tasto eliminato.', 'success');
}
async function duplicatePad(buttonId) {
  const preset = presetContainingButton(buttonId);
  const button = preset?.buttons.find((item) => item.id === buttonId);
  if (!preset || !button) return;
  const copy = clone(button);
  copy.id = uid('pad');
  copy.slot = Math.max(0, ...preset.buttons.map((item) => Number(item.slot) || 0)) + 1;
  copy.gridPosition = firstFreeGridPosition(preset, padGridGroup(copy));
  copy.custom = true;
  copy.label = `${button.label || `PAD ${button.slot || ''}`} (copia)`.trim();
  copy.usedCount = 0;
  copy.lastUsed = null;
  preset.buttons.push(copy);
  sortPresetButtonsByType(preset);
  await persist();
  closeModal();
  renderAll();
  openButtonEditor(copy.id);
  toast('Tasto duplicato. Modifica la copia e salvala.');
}

function trackIsAssigned(trackId) {
  // Un audio è necessario se è usato da un pad attivo oppure da una playlist
  // ancora presente. I pad disattivati restano recuperabili in MODIFICA, ma
  // non obbligano a collegare file che non servono durante l'uso normale.
  const usedByActivePad = state.presets.some((preset) => (preset.buttons || []).some((button) =>
    button.enabled !== false && button.sourceType === 'track' && button.sourceId === trackId
  ));
  const usedByPlaylist = (state.playlists || []).some((playlist) => (playlist.trackIds || []).includes(trackId));
  return usedByActivePad || usedByPlaylist;
}

function toast(message, type = '') {
  const region = $('#toast-region');
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.textContent = message;
  region.append(item);
  setTimeout(() => item.remove(), 3300);
}

function openModal(title, bodyHtml, options = {}) {
  if (activeModalCleanup) { try { activeModalCleanup(); } catch {} activeModalCleanup = null; }
  const root = $('#modal-root');
  const modalId = uid('modal');
  root.innerHTML = `
    <div class="modal-backdrop ${options.fullscreen ? 'modal-backdrop-fullscreen' : ''}" data-dismiss="true">
      <section class="modal ${options.wide ? 'wide' : ''} ${options.fullscreen ? 'fullscreen' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}" id="${modalId}">
        <header class="modal-header"><h2>${escapeHtml(title)}</h2><button class="modal-close" type="button" data-close-modal aria-label="Chiudi">×</button></header>
        <div class="modal-body">${bodyHtml}</div>
        ${options.footer === false ? '' : `<footer class="modal-footer">${options.footerHtml || '<button class="btn btn-quiet" type="button" data-close-modal>ANNULLA</button>'}</footer>`}
      </section>
    </div>`;
  root.querySelector('[data-close-modal]')?.focus();
  root.querySelector('[data-dismiss="true"]')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) closeModal();
  });
  root.querySelectorAll('[data-close-modal]').forEach((button) => button.addEventListener('click', closeModal));
  return root.querySelector(`#${modalId}`);
}
function closeModal() {
  if (activeModalCleanup) { try { activeModalCleanup(); } catch {} activeModalCleanup = null; }
  $('#modal-root').innerHTML = '';
}

function escapeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function initAudio() {
  if (audioContext) return audioContext;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) throw new Error('Web Audio API non supportata da questo browser.');
  audioContext = new Context();
  masterGain = audioContext.createGain();
  masterGain.gain.value = state.settings.muted ? 0 : state.settings.masterVolume / 100;
  masterGain.connect(audioContext.destination);
  return audioContext;
}
async function getDecodedTrack(trackId) {
  const track = getTrack(trackId);
  if (!track) throw new Error('Traccia non trovata.');
  if (track._buffer) return track._buffer;
  const blob = await dbGet('audio', track.audioKey);
  if (!blob) throw new Error(`File audio mancante: ${track.title}`);
  const ctx = initAudio();
  const bytes = await blob.arrayBuffer();
  const buffer = await ctx.decodeAudioData(bytes.slice(0));
  const wasListLike = Number(track.duration || 0) > LONG_AUDIO_LIST_THRESHOLD_SECONDS;
  track.duration = buffer.duration;
  Object.defineProperty(track, '_buffer', {value: buffer, configurable: true, writable: true, enumerable: false});
  const isListLike = Number(track.duration || 0) > LONG_AUDIO_LIST_THRESHOLD_SECONDS;
  if (wasListLike !== isListLike) {
    let reordered = false;
    state.presets.forEach((preset) => { if (sortPresetButtonsByType(preset)) reordered = true; });
    if (reordered) {
      await persist();
      if (currentView === 'board') renderBoard();
    }
  }
  return buffer;
}
async function resumeAudioContext() {
  const ctx = initAudio();
  if (ctx.state === 'suspended') await ctx.resume();
  return ctx;
}

function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  navigator.wakeLock.request('screen').then((lock) => { window._csWakeLock = lock; }).catch(() => {});
}
function releaseWakeLockIfIdle() {
  if (players.size) return;
  window._csWakeLock?.release?.().catch?.(() => {});
  window._csWakeLock = null;
}

function updateMasterGain() {
  const value = state.settings.muted ? 0 : state.settings.masterVolume / 100;
  if (audioContext && masterGain) masterGain.gain.setTargetAtTime(value, audioContext.currentTime, .025);
  $('#master-volume').value = state.settings.masterVolume;
  $('#master-volume-value').textContent = `${state.settings.masterVolume}%`;
  $('#mute-label').textContent = state.settings.muted ? 'UNMUTE' : 'MUTE';
  $('#mute-toggle').classList.toggle('fade-control', state.settings.muted);
}

async function startButton(buttonId) {
  const button = getButton(buttonId);
  if (!button || !button.enabled) return;
  const existing = players.get(buttonId);
  if (existing) {
    if (existing.paused) { await resumeChannel(existing); }
    else await stopChannel(existing, button.fadeOnStop ? button.stopFade : 0);
    return;
  }
  if (!button.sourceType || !button.sourceId) {
    if (editMode) openButtonEditor(buttonId);
    else toast('Questo pad non è ancora programmato. Attiva MODIFICA per configurarlo.');
    return;
  }
  if (state.settings.preventReclick && button.preventReclick && button._lastTap && Date.now() - button._lastTap < (button.reclickDelay ?? state.settings.reclickDelay)) return;
  button._lastTap = Date.now();
  try {
    await resumeAudioContext();
    const channel = {
      id: uid('player'), buttonId, buttonLabel: button.label || `PAD ${button.slot}`,
      trackIds: [], index: 0, playlist: null, source: null, gainNode: null,
      currentTrackId: '', offset: 0, startedAt: 0, paused: false, ignoreEnd: false,
      generation: 0, isNatural: false
    };
    if (button.sourceType === 'track') channel.trackIds = [button.sourceId];
    else {
      const playlist = getPlaylist(button.sourceId);
      if (!playlist || !playlist.trackIds.length) throw new Error('La playlist selezionata è vuota.');
      channel.playlist = playlist;
      channel.trackIds = [...playlist.trackIds];
      if (button.shuffle || playlist.shuffle) shuffleArray(channel.trackIds);
    }
    players.set(buttonId, channel);
    requestWakeLock();
    renderAll();
    await playChannelTrack(channel, channel.trackIds[0], 0, false);
  } catch (error) {
    players.delete(buttonId);
    renderAll();
    toast(`Riproduzione non riuscita: ${error.message}`, 'error');
  }
}
function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}
async function playChannelTrack(channel, trackId, offset = 0, isResume = false) {
  const track = getTrack(trackId);
  if (!track) throw new Error('Traccia non disponibile nella libreria.');
  const ctx = await resumeAudioContext();
  const buffer = await getDecodedTrack(trackId);
  const start = Math.max(0, Math.min(Number(track.trimStart) || 0, buffer.duration));
  const endCandidate = track.trimEnd == null ? buffer.duration : Number(track.trimEnd);
  const end = Math.max(start + .03, Math.min(Number.isFinite(endCandidate) ? endCandidate : buffer.duration, buffer.duration));
  const actualOffset = Math.max(start, Math.min(start + offset, end - .02));
  const duration = Math.max(.02, end - actualOffset);
  const source = ctx.createBufferSource();
  const gainNode = ctx.createGain();
  const generation = ++channel.generation;
  source.buffer = buffer;
  source.connect(gainNode);
  gainNode.connect(masterGain);
  const button = getButton(channel.buttonId);
  const padGain = Math.max(0, Math.min(2, Number(button?.gain ?? 1)));
  const gain = Math.max(0, Math.min(4, Number(track.gain ?? 1) * padGain));
  const fadeIn = isResume ? 0 : Math.max(0, Number(track.fadeIn) || 0);
  const fadeOut = Math.max(0, Number(track.fadeOut) || 0);
  const now = ctx.currentTime;
  gainNode.gain.cancelScheduledValues(now);
  gainNode.gain.setValueAtTime(fadeIn > 0 ? 0 : gain, now);
  if (fadeIn > 0) gainNode.gain.linearRampToValueAtTime(gain, now + Math.min(fadeIn, duration / 2));
  if (fadeOut > 0 && duration > fadeOut + .03) {
    gainNode.gain.setValueAtTime(gain, now + duration - fadeOut);
    gainNode.gain.linearRampToValueAtTime(0, now + duration);
  }
  channel.source = source;
  channel.gainNode = gainNode;
  channel.currentTrackId = trackId;
  channel.offset = actualOffset;
  channel.startedAt = now;
  channel.paused = false;
  channel.ignoreEnd = false;
  channel.isNatural = false;
  source.onended = () => {
    if (channel.generation !== generation || channel.ignoreEnd) return;
    if (players.get(channel.buttonId) !== channel) return;
    channel.source = null;
    channel.gainNode = null;
    advanceChannel(channel).catch((error) => {
      toast(error.message, 'error');
      finishChannel(channel);
    });
  };
  source.start(0, actualOffset, duration);
  renderAll();
}
async function advanceChannel(channel) {
  const button = getButton(channel.buttonId);
  if (!button) return finishChannel(channel);
  const playlist = channel.playlist;
  if (channel.trackIds.length === 1 && button.repeat) {
    return playChannelTrack(channel, channel.trackIds[0], 0, false);
  }
  if (channel.index < channel.trackIds.length - 1) {
    channel.index += 1;
    return playChannelTrack(channel, channel.trackIds[channel.index], 0, false);
  }
  if (playlist && (playlist.continuous || button.continuous || playlist.repeat || button.repeat)) {
    channel.index = 0;
    if (playlist.shuffle || button.shuffle) shuffleArray(channel.trackIds);
    return playChannelTrack(channel, channel.trackIds[0], 0, false);
  }
  finishChannel(channel);
}
function setFadeAllIndicator(active) {
  const button = $('#fade-all');
  if (!button) return;
  button.classList.toggle('fade-all-active', Boolean(active));
  button.setAttribute('aria-pressed', String(Boolean(active)));
}
function finishChannel(channel) {
  players.delete(channel.buttonId);
  if (fadeAllPending.has(channel)) {
    fadeAllPending.delete(channel);
    if (!fadeAllPending.size) setFadeAllIndicator(false);
  }
  if (tempButtons.has(channel.buttonId)) tempButtons.delete(channel.buttonId);
  renderAll();
  releaseWakeLockIfIdle();
  maybeStartQueuedButton();
}
async function stopChannel(channel, fadeSeconds = 0) {
  if (!channel || !players.has(channel.buttonId)) return;
  if (!channel.source || !channel.gainNode) return finishChannel(channel);
  const ctx = audioContext;
  const source = channel.source;
  const gainNode = channel.gainNode;
  channel.ignoreEnd = true;
  channel.generation += 1;
  const now = ctx.currentTime;
  const fade = Math.max(0, Number(fadeSeconds) || 0);
  try {
    if (fade > .02) {
      const currentGain = gainNode.gain.value;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(currentGain, now);
      gainNode.gain.linearRampToValueAtTime(0, now + fade);
      source.stop(now + fade + .025);
      setTimeout(() => finishChannel(channel), (fade + .08) * 1000);
    } else {
      source.stop(now);
      finishChannel(channel);
    }
  } catch { finishChannel(channel); }
}
async function pauseChannel(channel) {
  if (!channel?.source || channel.paused) return;
  const ctx = audioContext;
  const elapsed = Math.max(0, ctx.currentTime - channel.startedAt);
  channel.offset += elapsed;
  channel.ignoreEnd = true;
  channel.generation += 1;
  channel.paused = true;
  try { channel.source.stop(); } catch {}
  channel.source = null;
  channel.gainNode = null;
  renderAll();
}
async function resumeChannel(channel) {
  if (!channel?.paused) return;
  const trackId = channel.currentTrackId;
  const offset = channel.offset;
  await playChannelTrack(channel, trackId, offset - (Number(getTrack(trackId)?.trimStart) || 0), true);
}
function fadeAll() {
  const fade = Math.max(.1, Number(state.settings.defaultFade) || 1.8);
  const channels = [...players.values()];
  // Only channels that currently have a live audio source produce a fade.
  // Paused channels are stopped immediately and do not keep the button blinking.
  fadeAllPending = new Set(channels.filter((channel) => channel.source && channel.gainNode && !channel.paused));
  setFadeAllIndicator(fadeAllPending.size > 0);
  channels.forEach((channel) => stopChannel(channel, fade));
  if (fadeAllPending.size) {
    toast(`Dissolvenza in uscita attiva · ${fade.toFixed(1)} s`);
  } else {
    toast(channels.length ? 'Riproduzioni in pausa interrotte.' : 'Nessun brano in riproduzione.');
  }
}
function addToQueue(buttonId) {
  const button = getButton(buttonId);
  if (!button?.sourceId || !button.sourceType) return toast('Programma prima il pad.', 'error');
  state.queue.push({id: uid('queue'), buttonId, label: button.label || `PAD ${button.slot}`});
  persist(); renderAll(); toast('Aggiunto alla coda.');
  if (!players.size) maybeStartQueuedButton();
}
function maybeStartQueuedButton() {
  if (players.size || !state.queue.length) return;
  const item = state.queue.shift();
  persist(); renderAll();
  const queuedButton = item ? getButton(item.buttonId) : null;
  if (queuedButton?.enabled && queuedButton.sourceType && queuedButton.sourceId) startButton(item.buttonId);
  else maybeStartQueuedButton();
}

function renderPresetSelect() {
  const select = $('#preset-select');
  if (!select) return;
  select.innerHTML = state.presets.filter((p) => p.enabled).map((p) => `<option value="${p.id}" ${p.id === state.activePresetId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
  if (!select.value && state.presets.length) select.value = state.activePresetId;
}
function renderBoard() {
  const preset = activePreset();
  if (!preset) return;
  $('.control-deck').style.background = `linear-gradient(110deg,${hexToRgba(preset.theme || '#182838', .84)},#192636)`;
  $('.control-deck').style.borderColor = hexToRgba(preset.theme || '#405a73', .95);
  const grid = $('#soundboard-grid');
  if (sortPresetButtonsByType(preset)) persist();
  const buttons = preset.buttons || [];
  // In presentazione mostra i pulsanti configurati. In modifica mostra anche
  // i pad custom appena creati ma ancora da associare a un audio/playlist.
  const configuredButtons = buttons.filter((button) => {
    const hasTrack = button.sourceType === 'track' && Boolean(getTrack(button.sourceId));
    const playlist = button.sourceType === 'playlist' ? getPlaylist(button.sourceId) : null;
    const hasPlaylist = Boolean(playlist && (playlist.trackIds || []).length);
    const newEmptyCustom = editMode && button.custom && !button.sourceId;
    return (hasTrack || hasPlaylist || newEmptyCustom) && (button.enabled !== false || editMode);
  });
  const visibleButtons = configuredButtons;
  const emptyBoardHint = !visibleButtons.length && !editMode
    ? '<div class="empty-board-prompt">PRESET VUOTO</div>'
    : '';

  const columns = getPadGridColumns();
  const gridCellStyle = (position) => `grid-column:${(position % columns) + 1};grid-row:${Math.floor(position / columns) + 1};`;
  const renderPad = (button, position, groupName) => {
    const channel = players.get(button.id);
    const track = button.sourceType === 'track' ? getTrack(button.sourceId) : null;
    const playlist = button.sourceType === 'playlist' ? getPlaylist(button.sourceId) : null;
    const listLike = isListLikePad(button);
    const longAudio = Boolean(track && listLike && Number(track.duration || 0) > LONG_AUDIO_LIST_THRESHOLD_SECONDS);
    const title = button.label || (track?.title || playlist?.name || 'PAD');
    const sourceLabel = longAudio ? `AUDIO LUNGO · ${formatTime(track.duration)}` : (track?.title || (playlist ? `${playlist.trackIds.length} TRACCE` : 'CONFIGURA AUDIO'));
    const playing = Boolean(channel && !channel.paused);
    const disabled = button.enabled === false;
    const border = getPadDisplayColor(button, position);
    const alpha = (state.settings.buttonTransparency ?? 100) / 100;
    const classes = ['sound-pad', listLike ? 'playlist-pad' : (track ? 'track-pad' : 'unassigned-pad'), playing ? 'playing' : '', button.custom ? 'custom-pad' : '', button.size === 'wide' ? 'size-wide' : '', button.size === 'large' ? 'size-large' : '', disabled ? 'disabled-pad' : ''].filter(Boolean).join(' ');
    const sourceState = disabled ? 'DISATTIVATO' : (track?.missing ? 'FILE DA COLLEGARE' : (listLike ? 'LIST' : 'AUDIO TRACK'));
    return `<div class="${classes}" role="button" tabindex="0" data-pad-id="${button.id}" data-grid-group="${groupName}" data-grid-position="${position}" draggable="false" style="${gridCellStyle(position)};--pad-border:${hexToRgba(border,alpha)};--pad-bg:${hexToRgba(border,Math.min(.92, .76 * alpha))}" aria-label="${escapeHtml(title)}">
      <div class="pad-top">${playing ? '<span class="pad-state">PLAYING</span>' : (disabled ? '<span class="pad-state">DISABLED</span>' : (channel?.paused ? '<span class="pad-state">PAUSED</span>' : ''))}</div>
      ${editMode ? `<button type="button" class="pad-menu" data-pad-menu="${button.id}" aria-label="Modifica pad">⋮</button>` : ''}
      <div><div class="pad-name">${escapeHtml(title)}</div><div class="pad-source">${escapeHtml(sourceLabel)}</div></div>
      <div class="pad-bottom"><span class="pad-type">${listLike ? 'LIST' : (track ? 'BRANO' : sourceState)}</span><span class="pad-play">${playing ? 'Ⅱ' : '▶'}</span></div>
    </div>`;
  };

  const trackButtons = visibleButtons.filter((button) => !isListLikePad(button));
  const listButtons = visibleButtons.filter((button) => isListLikePad(button));
  const renderGroupCells = (groupButtons, groupName, addPadMarkup) => {
    const byPosition = new Map(groupButtons.map((button) => [Number(button.gridPosition), button]));
    const addPosition = editMode ? firstFreeGridPosition(preset, groupName) : -1;
    const lastPosition = Math.max(-1, ...byPosition.keys(), addPosition);
    let html = '';
    for (let position = 0; position <= lastPosition; position += 1) {
      const button = byPosition.get(position);
      if (button) html += renderPad(button, position, groupName);
      else if (editMode && position === addPosition) html += addPadMarkup.replace(' data-grid-style=""', ` data-grid-group="${groupName}" data-grid-position="${position}" style="${gridCellStyle(position)}"`);
      else html += `<div class="pad-slot-empty" data-grid-group="${groupName}" data-grid-position="${position}" style="${gridCellStyle(position)}" aria-hidden="true"></div>`;
    }
    return html;
  };
  const addTrackPad = `<button class="sound-pad empty add-pad" type="button" data-add-custom-pad="track" data-grid-style=""><div class="pad-top"></div><div><div class="pad-name">NUOVO PAD</div><div class="pad-source">Aggiungi brano singolo</div></div><div class="pad-bottom"><span class="pad-type">BRANO</span><span class="pad-play">＋</span></div></button>`;
  const addListPad = `<button class="sound-pad empty add-pad" type="button" data-add-custom-pad="playlist" data-grid-style=""><div class="pad-top"></div><div><div class="pad-name">NUOVO TASTO LIST</div><div class="pad-source">Associa una playlist</div></div><div class="pad-bottom"><span class="pad-type">LIST</span><span class="pad-play">＋</span></div></button>`;
  const trackSection = (trackButtons.length || editMode) ? `
    <section class="pad-group-box pad-group-tracks" aria-label="Brani singoli">
      <div class="pad-group-grid" data-pad-grid-group="tracks">${renderGroupCells(trackButtons, 'tracks', addTrackPad)}</div>
    </section>` : '';
  const listSection = (listButtons.length || editMode) ? `
    <section class="pad-group-box pad-group-lists" aria-label="Playlist e audio lunghi">
      <div class="pad-group-grid" data-pad-grid-group="lists">${renderGroupCells(listButtons, 'lists', addListPad)}</div>
    </section>` : '';

  grid.innerHTML = `${emptyBoardHint}${trackSection}${listSection}`;
  $('#edit-toggle').classList.toggle('fade-control', editMode);
  $('#edit-toggle').innerHTML = `<span class="control-icon">${editMode ? '✓' : '✎'}</span><span>${editMode ? 'FINE MODIFICA' : 'MODIFICA'}</span>`;
  renderPresetSelect();
}
function renderLibrary() {
  $('#track-count').textContent = state.tracks.length;
  const search = ($('#track-search')?.value || '').trim().toLowerCase();
  const assignedCount = state.tracks.filter((track) => trackIsAssigned(track.id)).length;
  const totalBytes = [...new Map(state.tracks.map((track) => [track.audioKey, track])).values()].reduce((sum, track) => sum + (track.size || 0), 0);
  $('#library-summary').textContent = `${state.tracks.length} tracce · ${formatBytes(totalBytes)} · ${assignedCount} associate`;
  const missingAudio = allSportsAudioGroups().length;
  const linker = $('#external-audio-linker');
  if (linker) {
    linker.classList.toggle('hidden', missingAudio === 0);
    $('#external-audio-linker-note').textContent = `${missingAudio} file audio ancora necessari per i pad attivi e le playlist. I brani non utilizzati non vengono richiesti.`;
  }
  const rows = state.tracks.filter((track) => {
    const matches = !search || `${track.title} ${(track.tags || []).join(' ')}`.toLowerCase().includes(search);
    const assigned = trackIsAssigned(track.id);
    return matches && (activeTrackFilter === 'all' || (activeTrackFilter === 'used' ? assigned : !assigned));
  });
  $('#track-list').innerHTML = rows.map((track) => `
    <div class="track-row">
      <div class="track-icon">♫</div>
      <div class="track-main"><div class="track-title">${escapeHtml(track.title)}</div><div class="track-meta">${track.missing ? (trackIsAssigned(track.id) ? '<span class="tag" style="color:#e8a05f">FILE DA COLLEGARE</span> · ' : '<span class="tag">NON ASSOCIATA · FILE NON NECESSARIO</span> · ') : ''}${formatTime(track.duration || 0)} · ${formatBytes(track.size || 0)} · ${(track.tags || []).map(escapeHtml).join(', ') || 'Nessun tag'}${trackIsAssigned(track.id) ? ' · <span class="tag">ASSOCIATA</span>' : ''}</div></div>
      <div class="track-actions">${track.missing ? '' : `<button class="small-btn" data-track-preview="${track.id}">▶ ASCOLTA</button>`}<button class="small-btn" data-track-edit="${track.id}" ${track.missing ? 'disabled' : ''}>MODIFICA</button><button class="small-btn danger" data-track-delete="${track.id}">ELIMINA</button></div>
    </div>`).join('');
  $('#library-empty').classList.toggle('visible', rows.length === 0 && state.tracks.length === 0);
}
function renderPlaylists() {
  $('#playlist-count').textContent = state.playlists.length;
  $('#playlist-empty').classList.toggle('visible', state.playlists.length === 0);
  $('#playlist-list').innerHTML = state.playlists.map((playlist) => `
    <article class="playlist-card"><div class="card-kicker">AUDIO SEQUENCE</div><h3>${escapeHtml(playlist.name)}</h3><p>${playlist.trackIds.length} / ${MAX_PLAYLIST_TRACKS} tracce · ${playlist.shuffle ? 'Casuale' : 'Sequenza'} · ${playlist.continuous ? 'Ripetizione continua' : (playlist.repeat ? 'Ripeti playlist' : 'Una volta')}</p>
      <div class="playlist-card-actions"><button class="small-btn" data-playlist-play="${playlist.id}">▶ RIPRODUCI</button><button class="small-btn" data-playlist-edit="${playlist.id}">MODIFICA</button><button class="small-btn danger" data-playlist-delete="${playlist.id}">ELIMINA</button></div></article>`).join('');
}
function renderPresets() {
  $('#preset-count').textContent = state.presets.length;
  $('#preset-list').innerHTML = state.presets.map((preset) => {
    const configuredCount = (preset.buttons || []).filter((button) => button.sourceType && button.sourceId).length;
    return `
    <article class="preset-card ${preset.id === state.activePresetId ? 'active-preset' : ''}"><div class="card-kicker"><span class="preset-color" style="background:${preset.titleColor}"></span>${preset.id === state.activePresetId ? 'ATTIVO' : (preset.enabled ? 'DISPONIBILE' : 'DISABILITATO')}</div><h3>${escapeHtml(preset.name)}</h3><p>${configuredCount} pad configurati</p>
      <div class="preset-card-actions"><button class="small-btn" data-preset-use="${preset.id}" ${preset.enabled ? '' : 'disabled'}>APRI</button><button class="small-btn" data-preset-edit="${preset.id}">MODIFICA</button><button class="small-btn" data-preset-clone="${preset.id}">CLONA</button></div></article>`;
  }).join('');
  renderPresetSelect();
}
function renderNowPlaying() {
  const list = [...players.values()];
  $('#now-playing-list').innerHTML = list.length ? list.map((channel) => {
    const track = getTrack(channel.currentTrackId);
    return `<div class="now-item"><div class="now-art">♫</div><div class="now-copy"><div class="now-name">${escapeHtml(track?.title || channel.buttonLabel)}</div><div class="now-meta">${escapeHtml(channel.buttonLabel)} · ${channel.paused ? 'IN PAUSA' : 'IN RIPRODUZIONE'}</div></div><div class="now-actions"><button class="mini-action" data-player-pause="${channel.buttonId}" title="Pausa / Riprendi">${channel.paused ? '▶' : 'Ⅱ'}</button><button class="mini-action" data-player-stop="${channel.buttonId}" title="Stop">■</button></div></div>`;
  }).join('') : '<div class="rail-empty">Nessun audio in riproduzione</div>';
  $('#queue-count').textContent = state.queue.length;
  $('#queue-preview').innerHTML = state.queue.length ? state.queue.slice(0, 7).map((item, index) => `<div class="queue-row"><span class="queue-number">${index + 1}</span><span class="queue-name">${escapeHtml(item.label)}</span><button class="widget-edit" data-queue-remove="${item.id}" title="Rimuovi">×</button></div>`).join('') : '<div class="rail-empty">La coda è vuota</div>';
}
function renderPlugins() {
  let stack = $('#plugin-stack');
  if (!stack) {
    stack = document.createElement('div'); stack.id = 'plugin-stack';
    $('.right-rail')?.insertBefore(stack, $('.rail-bottom'));
  }
  const plugins = state.settings.plugins || {};
  $('#quick-notes-widget')?.classList.toggle('hidden', !plugins.notes);
  const cards = [];
  if (plugins.browser) cards.push(`<div class="rail-widget"><div class="rail-widget-heading"><span>WEB VIEW</span><button class="widget-edit" data-action="browser-url">↗</button></div><iframe title="Web view personalizzata" src="${escapeHtml(escapeUrl(state.settings.browserUrl) || 'about:blank')}" sandbox="allow-forms allow-scripts allow-same-origin" style="width:100%;height:130px;border:0;border-radius:6px;background:#fff"></iframe></div>`);
  if (plugins.image && state.settings.customImage) cards.push(`<div class="rail-widget"><div class="rail-widget-heading"><span>IMMAGINE PERSONALIZZATA</span></div><img src="${escapeHtml(state.settings.customImage)}" alt="Immagine personalizzata" style="width:100%;max-height:150px;object-fit:contain;border-radius:6px"></div>`);
  stack.innerHTML = cards.join('');
  $('.board-widgets')?.classList.toggle('hidden', cards.length === 0);
  stack.style.opacity = String((state.settings.pluginTransparency ?? 100) / 100);
}
function renderStatus() {
  const online = navigator.onLine;
  $('#connection-label').textContent = online ? 'ONLINE · LOCAL READY' : 'OFFLINE READY';
  $('.status-dot').style.background = online ? 'var(--green)' : '#e8a05f';
  $('#storage-percent').textContent = 'LOCALE';
  if (navigator.storage?.estimate) navigator.storage.estimate().then((estimate) => {
    const used = estimate.usage || 0, quota = estimate.quota || 0;
    const pct = quota ? Math.min(100, Math.round(used / quota * 100)) : 0;
    $('#storage-percent').textContent = quota ? `${pct}%` : 'LOCALE';
    $('#storage-bar-fill').style.width = `${pct}%`;
    $('#storage-note').textContent = quota ? `${formatBytes(used)} di ${formatBytes(quota)} utilizzati` : 'I file restano sul dispositivo';
  }).catch(() => {});
  $('#battery-indicator').textContent = 'BATTERY —';
  if (navigator.getBattery) navigator.getBattery().then((battery) => {
    const update = () => { $('#battery-indicator').textContent = `BATTERY ${Math.round(battery.level * 100)}%${battery.charging ? ' ⚡' : ''}`; };
    update(); battery.addEventListener('levelchange', update); battery.addEventListener('chargingchange', update);
  }).catch(() => {});
}
function renderAll() {
  renderBoard(); renderLibrary(); renderPlaylists(); renderPresets(); renderNowPlaying(); renderPlugins(); renderStatus(); updateMasterGain();
}

async function importFiles(files, options = {}) {
  const accepted = [...(files || [])].filter((file) => file.type?.startsWith('audio/') || /\.(mp3|wav|m4a|aac|mp4)$/i.test(file.name));
  if (!accepted.length) {
    if (options.notify !== false) toast('Nessun file audio supportato selezionato.', 'error');
    return [];
  }
  const pending = accepted.slice(0, Math.max(0, 500 - state.tracks.length));
  const importedIds = [];
  for (const file of pending) {
    try {
      const audioKey = uid('audio');
      await dbPut('audio', file, audioKey);
      let duration = 0;
      try {
        const bytes = await file.arrayBuffer();
        const ctx = initAudio();
        const decoded = await ctx.decodeAudioData(bytes.slice(0));
        duration = decoded.duration;
      } catch {
        duration = await readDurationFallback(file);
      }
      const track = {
        id: uid('track'), audioKey, title: file.name.replace(/\.[^.]+$/, ''),
        originalName: file.name, size: file.size, type: file.type || 'audio/*',
        duration, trimStart: 0, trimEnd: duration || null, fadeIn: 0, fadeOut: 0,
        gain: 1, tags: []
      };
      state.tracks.push(track);
      importedIds.push(track.id);
      if (importedIds.length % 5 === 0 && options.notify !== false) toast(`${importedIds.length} file importati…`);
    } catch (error) {
      toast(`Errore su ${file.name}: ${error.message}`, 'error');
    }
  }
  await persist();
  if (options.render !== false) renderAll();
  if (options.notify !== false) toast(`${importedIds.length} file audio importati.`, 'success');
  return importedIds;
}
function readDurationFallback(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => { const duration = Number.isFinite(audio.duration) ? audio.duration : 0; URL.revokeObjectURL(url); resolve(duration); };
    audio.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    audio.src = url;
  });
}
async function previewTrack(trackId) {
  try {
    await resumeAudioContext();
    const button = {id: uid('preview'), label: 'Anteprima', fadeOnStop: false};
    const channel = {id: button.id, buttonId: button.id, buttonLabel: button.label, trackIds: [trackId], index: 0, playlist: null, source: null, gainNode: null, currentTrackId: '', offset: 0, startedAt: 0, paused: false, ignoreEnd: false, generation: 0};
    players.set(button.id, channel);
    renderAll();
    await playChannelTrack(channel, trackId, 0, false);
  } catch (error) { toast(error.message, 'error'); }
}

function openTrackEditor(trackId, returnToButtonId = '') {
  const track = getTrack(trackId);
  if (!track) return;
  const duration = Math.max(0, Number(track.duration) || 0);
  const initialEnd = track.trimEnd == null ? duration : Math.min(duration || Number(track.trimEnd), Number(track.trimEnd));
  const safeStart = Math.max(0, Math.min(Number(track.trimStart) || 0, Math.max(0, initialEnd - .1)));
  const safeEnd = Math.max(safeStart + .1, initialEnd || duration || safeStart + .1);
  const rangeMax = Math.max(duration, safeEnd, .1);
  const missingAudio = Boolean(track.missing);
  const modal = openModal('Modifica traccia audio', `
    <div class="track-editor-meta">${escapeHtml(track.originalName)} · ${formatBytes(track.size)} · ${formatTime(duration)}</div>
    <div class="field"><label>NOME VISUALIZZATO</label><input id="edit-track-title" maxlength="90" value="${escapeHtml(track.title)}"></div>
    <div class="field"><label>TAG (separati da virgola)</label><input id="edit-track-tags" value="${escapeHtml((track.tags || []).join(', '))}" placeholder="ingresso, riscaldamento, ace"></div>

    <section class="track-trim-panel" aria-label="Selezione del tratto audio">
      <div class="track-trim-heading"><strong>TAGLIO AUDIO</strong><span>TRASCINA GLI INDICATORI</span></div>
      <div class="trim-timeline-wrap">
        <div class="trim-timeline" id="edit-track-timeline" style="--trim-start:${duration ? safeStart / rangeMax * 100 : 0}%;--trim-end:${duration ? safeEnd / rangeMax * 100 : 100}%;--trim-playhead:${duration ? safeStart / rangeMax * 100 : 0}%">
          <div class="trim-timeline-base"></div>
          <div class="trim-timeline-selection" id="edit-track-selection"></div>
          <div class="trim-timeline-playhead" id="edit-track-playhead"></div>
          <input id="edit-track-start-range" class="trim-range trim-range-start" type="range" min="0" max="${rangeMax}" step="0.01" value="${safeStart}" aria-label="Punto di inizio">
          <input id="edit-track-end-range" class="trim-range trim-range-end" type="range" min="0" max="${rangeMax}" step="0.01" value="${safeEnd}" aria-label="Punto di fine">
        </div>
        <div class="trim-timeline-labels"><span>0:00</span><span>${formatTime(duration)}</span></div>
      </div>
      <div class="trim-time-fields">
        <div class="field"><label>INIZIO · SECONDI</label><input id="edit-track-start" type="number" min="0" max="${rangeMax}" step="0.01" value="${safeStart.toFixed(2)}"></div>
        <div class="field"><label>FINE · SECONDI</label><input id="edit-track-end" type="number" min="0.01" max="${rangeMax}" step="0.01" value="${safeEnd.toFixed(2)}"></div>
      </div>
      <div class="track-preview-panel">
        <div class="track-preview-actions">
          <button type="button" class="btn btn-primary" id="edit-track-preview-play" ${missingAudio ? 'disabled' : ''}>▶ ASCOLTA SELEZIONE</button>
          <button type="button" class="btn btn-quiet" id="edit-track-preview-stop" disabled>■ STOP</button>
          <span class="track-preview-status" id="edit-track-preview-status">${missingAudio ? 'File audio da collegare' : 'Anteprima pronta'}</span>
        </div>
        <div class="track-preview-progress"><div id="edit-track-preview-progress"></div></div>
        <div class="track-preview-time"><span id="edit-track-preview-current">${formatTime(safeStart)}</span><span id="edit-track-preview-finish">${formatTime(safeEnd)}</span></div>
      </div>
      <p class="hint">Sposta i due indicatori per scegliere inizio e fine. Puoi anche inserire i secondi manualmente. ASCOLTA SELEZIONE riproduce soltanto il tratto compreso tra i due punti.</p>
    </section>

    <div class="modal-subhead">DISSOLVENZE E GUADAGNO</div>
    <div class="form-grid">
      <div class="field"><label>FADE IN (secondi)</label><input id="edit-track-fade-in" type="number" min="0" max="30" step="0.1" value="${Number(track.fadeIn || 0)}"></div>
      <div class="field"><label>FADE OUT (secondi)</label><input id="edit-track-fade-out" type="number" min="0" max="30" step="0.1" value="${Number(track.fadeOut || 0)}"></div>
      <div class="field full"><label>GUADAGNO TRACCIA · 0–200%</label><div class="range-line"><input id="edit-track-gain" type="range" min="0" max="200" value="${Math.round((track.gain ?? 1) * 100)}"><output id="edit-track-gain-label">${Math.round((track.gain ?? 1) * 100)}%</output></div></div>
    </div>
    <p class="hint">I punti di taglio e le dissolvenze sono applicati in riproduzione, senza modificare il file originale. Il guadagno può superare il 100%: usa valori alti con attenzione per evitare distorsione.</p>
  `, {wide: true, fullscreen: true, footerHtml: '<button class="btn btn-quiet" id="cancel-track-edit">ANNULLA</button><button class="btn btn-primary" id="save-track-edit">SALVA MODIFICHE</button>'});

  const startRange = $('#edit-track-start-range', modal);
  const endRange = $('#edit-track-end-range', modal);
  const startInput = $('#edit-track-start', modal);
  const endInput = $('#edit-track-end', modal);
  const timeline = $('#edit-track-timeline', modal);
  const playButton = $('#edit-track-preview-play', modal);
  const stopButton = $('#edit-track-preview-stop', modal);
  const gain = $('#edit-track-gain', modal);
  let previewAudio = null;
  let previewUrl = '';
  let previewReady = false;
  let previewLoading = false;

  const currentStart = () => Math.max(0, Number(startRange.value) || 0);
  const currentEnd = () => Math.max(currentStart() + .1, Number(endRange.value) || rangeMax);
  const updatePreviewLabels = (time = currentStart()) => {
    $('#edit-track-preview-current', modal).textContent = formatTime(time);
    $('#edit-track-preview-finish', modal).textContent = formatTime(currentEnd());
  };
  const updateTimeline = (playTime = null) => {
    const start = currentStart();
    const finish = currentEnd();
    const startPct = Math.max(0, Math.min(100, start / rangeMax * 100));
    const endPct = Math.max(startPct, Math.min(100, finish / rangeMax * 100));
    const playPct = playTime == null ? startPct : Math.max(0, Math.min(100, Number(playTime) / rangeMax * 100));
    timeline.style.setProperty('--trim-start', `${startPct}%`);
    timeline.style.setProperty('--trim-end', `${endPct}%`);
    timeline.style.setProperty('--trim-playhead', `${playPct}%`);
    $('#edit-track-selection', modal).style.left = `${startPct}%`;
    $('#edit-track-selection', modal).style.width = `${Math.max(0, endPct - startPct)}%`;
    $('#edit-track-playhead', modal).style.left = `${playPct}%`;
    updatePreviewLabels(playTime == null ? start : playTime);
  };
  const clampStart = (value) => Math.max(0, Math.min(rangeMax - .1, Number(value) || 0));
  const clampEnd = (value) => Math.max(.1, Math.min(rangeMax, Number(value) || rangeMax));
  const syncFromRanges = (changed) => {
    let start = clampStart(startRange.value);
    let finish = clampEnd(endRange.value);
    if (finish - start < .1) {
      if (changed === 'start') start = Math.max(0, finish - .1);
      else finish = Math.min(rangeMax, start + .1);
    }
    startRange.value = String(start);
    endRange.value = String(finish);
    startInput.value = start.toFixed(2);
    endInput.value = finish.toFixed(2);
    updateTimeline(previewAudio && !previewAudio.paused ? previewAudio.currentTime : null);
    if (previewAudio && !previewAudio.paused && previewAudio.currentTime >= finish) {
      previewAudio.pause();
      previewAudio.currentTime = finish;
      setPreviewState(false, 'Fine selezione');
    } else if (previewAudio && !previewAudio.paused && previewAudio.currentTime < start) {
      previewAudio.currentTime = start;
    }
  };
  const syncFromNumberInputs = (changed) => {
    let start = clampStart(startInput.value);
    let finish = clampEnd(endInput.value);
    if (finish - start < .1) {
      if (changed === 'start') start = Math.max(0, finish - .1);
      else finish = Math.min(rangeMax, start + .1);
    }
    startRange.value = String(start);
    endRange.value = String(finish);
    startInput.value = start.toFixed(2);
    endInput.value = finish.toFixed(2);
    updateTimeline(previewAudio && !previewAudio.paused ? previewAudio.currentTime : null);
  };
  function setPreviewState(playing, message = '') {
    playButton.textContent = playing ? 'Ⅱ PAUSA ANTEPRIMA' : '▶ ASCOLTA SELEZIONE';
    stopButton.disabled = !previewReady;
    $('#edit-track-preview-status', modal).textContent = message || (playing ? 'Riproduzione in corso' : 'Anteprima pronta');
  }
  const updatePlayhead = () => {
    if (!previewAudio) return;
    const time = Number(previewAudio.currentTime) || 0;
    updateTimeline(time);
    const start = currentStart();
    const finish = currentEnd();
    const progress = Math.max(0, Math.min(100, (time - start) / Math.max(.1, finish - start) * 100));
    $('#edit-track-preview-progress', modal).style.width = `${progress}%`;
    if (!previewAudio.paused && time >= finish - .025) {
      previewAudio.pause();
      previewAudio.currentTime = finish;
      setPreviewState(false, 'Fine selezione');
      updatePlayhead();
    }
  };
  const ensurePreviewAudio = async () => {
    if (previewAudio && previewReady) return previewAudio;
    if (previewLoading) return null;
    previewLoading = true;
    try {
      const blob = await dbGet('audio', track.audioKey);
      if (!blob) throw new Error('File audio non disponibile: collega nuovamente questo brano.');
      previewUrl = URL.createObjectURL(blob);
      previewAudio = new Audio();
      previewAudio.preload = 'auto';
      previewAudio.src = previewUrl;
      previewAudio.volume = state.settings.muted ? 0 : Math.max(0, Math.min(1, Number(state.settings.masterVolume) / 100));
      previewAudio.addEventListener('timeupdate', updatePlayhead);
      previewAudio.addEventListener('ended', () => { setPreviewState(false, 'Fine selezione'); updatePlayhead(); });
      previewAudio.addEventListener('error', () => setPreviewState(false, 'Impossibile leggere il file audio'));
      await new Promise((resolve, reject) => {
        if (previewAudio.readyState >= 1) return resolve();
        const timer = setTimeout(() => reject(new Error('Caricamento anteprima scaduto.')), 12000);
        previewAudio.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, {once: true});
        previewAudio.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Formato audio non supportato per l’anteprima.')); }, {once: true});
        previewAudio.load();
      });
      const actualDuration = Number(previewAudio.duration);
      if (Number.isFinite(actualDuration) && actualDuration > 0) {
        track.duration = actualDuration;
        startRange.max = String(actualDuration); endRange.max = String(actualDuration);
        startInput.max = String(actualDuration); endInput.max = String(actualDuration);
        const safeFinish = Math.min(currentEnd(), actualDuration);
        endRange.value = String(Math.max(currentStart() + .1, safeFinish));
        endInput.value = Number(endRange.value).toFixed(2);
      }
      previewReady = true;
      updateTimeline();
      stopButton.disabled = false;
      return previewAudio;
    } finally { previewLoading = false; }
  };

  startRange.addEventListener('input', () => syncFromRanges('start'));
  endRange.addEventListener('input', () => syncFromRanges('end'));
  startInput.addEventListener('change', () => syncFromNumberInputs('start'));
  endInput.addEventListener('change', () => syncFromNumberInputs('end'));
  timeline.addEventListener('click', (event) => {
    if (event.target instanceof HTMLInputElement) return;
    if (!previewAudio) return;
    const rect = timeline.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const targetTime = fraction * rangeMax;
    previewAudio.currentTime = Math.max(currentStart(), Math.min(targetTime, currentEnd()));
    updatePlayhead();
  });
  playButton.addEventListener('click', async () => {
    try {
      const audio = await ensurePreviewAudio();
      if (!audio) return;
      if (!audio.paused) {
        audio.pause();
        setPreviewState(false, 'Anteprima in pausa');
        return;
      }
      const start = currentStart();
      const finish = currentEnd();
      if (finish - start < .1) return toast('Seleziona un tratto audio valido.', 'error');
      if (audio.currentTime < start || audio.currentTime >= finish - .025) audio.currentTime = start;
      audio.volume = state.settings.muted ? 0 : Math.max(0, Math.min(1, Number(state.settings.masterVolume) / 100));
      await audio.play();
      setPreviewState(true, 'Riproduzione in corso');
      updatePlayhead();
    } catch (error) {
      setPreviewState(false, error.message || 'Anteprima non disponibile');
      toast(error.message || 'Impossibile avviare l’anteprima.', 'error');
    }
  });
  stopButton.addEventListener('click', () => {
    if (!previewAudio) return;
    previewAudio.pause();
    previewAudio.currentTime = currentStart();
    $('#edit-track-preview-progress', modal).style.width = '0%';
    setPreviewState(false, 'Anteprima fermata');
    updatePlayhead();
  });
  gain.addEventListener('input', () => $('#edit-track-gain-label', modal).textContent = `${gain.value}%`);

  activeModalCleanup = () => {
    if (previewAudio) {
      previewAudio.pause();
      previewAudio.removeAttribute('src');
      previewAudio.load();
      previewAudio = null;
    }
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
  };
  updateTimeline();
  $('#cancel-track-edit', modal).addEventListener('click', () => { closeModal(); if (returnToButtonId) openButtonEditor(returnToButtonId); });
  $('#save-track-edit', modal).addEventListener('click', async () => {
    const start = Number(startInput.value);
    const finish = Number(endInput.value);
    if (!Number.isFinite(start) || !Number.isFinite(finish) || start < 0 || finish <= start || (track.duration && finish > track.duration + .1)) return toast('Controlla i valori di inizio e fine.', 'error');
    track.title = $('#edit-track-title', modal).value.trim() || track.title;
    track.tags = $('#edit-track-tags', modal).value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 30);
    track.trimStart = start; track.trimEnd = finish;
    track.fadeIn = Math.max(0, Number($('#edit-track-fade-in', modal).value) || 0);
    track.fadeOut = Math.max(0, Number($('#edit-track-fade-out', modal).value) || 0);
    track.gain = Math.max(0, Math.min(2, Number(gain.value) / 100));
    delete track._buffer;
    await persist(); closeModal(); renderAll(); toast('Traccia aggiornata.', 'success');
    if (returnToButtonId) openButtonEditor(returnToButtonId);
  });
}

async function deleteTrack(trackId) {
  const track = getTrack(trackId); if (!track) return;
  const isUsed = trackIsAssigned(trackId);
  const confirmed = await confirmDialog('Eliminare questa traccia?', isUsed ? 'La traccia verrà rimossa anche dalle playlist e dai pad che la utilizzano.' : 'Il file audio verrà rimosso dall’archivio locale.');
  if (!confirmed) return;
  for (const preset of state.presets) for (const button of preset.buttons) if (button.sourceType === 'track' && button.sourceId === trackId) { button.sourceType = ''; button.sourceId = ''; }
  state.playlists.forEach((playlist) => playlist.trackIds = playlist.trackIds.filter((id) => id !== trackId));
  state.tracks = state.tracks.filter((item) => item.id !== trackId);
  const audioStillUsed = state.tracks.some((item) => item.id !== trackId && item.audioKey === track.audioKey);
  if (!audioStillUsed) await dbDelete('audio', track.audioKey);
  await persist(); renderAll(); toast('Traccia eliminata.');
}
function confirmDialog(title, message) {
  return new Promise((resolve) => {
    const modal = openModal(title, `<p style="font-size:11px;line-height:1.65;color:#a6b6c5;margin:0">${escapeHtml(message)}</p>`, {footerHtml: '<button class="btn btn-quiet" id="confirm-no">ANNULLA</button><button class="btn btn-primary" id="confirm-yes">CONFERMA</button>'});
    $('#confirm-no', modal).addEventListener('click', () => { closeModal(); resolve(false); });
    $('#confirm-yes', modal).addEventListener('click', () => { closeModal(); resolve(true); });
  });
}

function openButtonEditor(buttonId) {
  const button = getButton(buttonId);
  if (!button) return;
  const currentSource = button.sourceId || '';
  const modal = openModal(button.custom ? 'Configura tasto personalizzato' : `Configura tasto ${String(button.slot).padStart(2, '0')}`, `
    <div class="field"><label>NOME DEL TASTO</label><input id="edit-pad-label" maxlength="55" value="${escapeHtml(button.label)}" placeholder="es. Ingresso squadra"></div>
    <div class="form-grid">
      <div class="field"><label>TIPO DI CONTENUTO</label><select id="edit-pad-type"><option value="">Nessuno</option><option value="track" ${button.sourceType === 'track' ? 'selected' : ''}>Brano singolo</option><option value="playlist" ${button.sourceType === 'playlist' ? 'selected' : ''}>Playlist</option></select></div>
      <div class="field full pad-color-field"><label>COLORE TASTO</label><div class="pad-color-picker"><div class="pad-color-palette" id="edit-pad-color-palette" role="group" aria-label="Colori già utilizzati nei tasti">${(() => { const selected = getButtonDisplayColor(button); const colors = getConfiguredPadColors(); if (!colors.includes(selected)) colors.unshift(selected); return colors.map((color) => `<button type="button" class="pad-color-swatch${color === selected ? ' selected' : ''}" data-pad-color="${color}" style="--swatch-color:${color}" title="${color}" aria-label="Seleziona colore ${color}" aria-pressed="${color === selected ? 'true' : 'false'}"><span>${color.toUpperCase()}</span></button>`).join(''); })()}</div><div class="pad-color-custom"><input id="edit-pad-color" class="pad-color-input" type="color" value="${escapeHtml(getButtonDisplayColor(button))}" aria-label="Scegli un colore personalizzato"><span>ALTRO COLORE</span></div></div><p class="hint">La palette raccoglie automaticamente tutti i colori attualmente applicati ai tasti configurati, in tutti i preset.</p></div>
      <div class="field full" id="pad-track-field">
        <label>BRANO AUDIO</label>
        <select id="edit-pad-track"><option value="">Seleziona un brano…</option>${state.tracks.map((track) => `<option value="${track.id}" ${button.sourceType === 'track' && currentSource === track.id ? 'selected' : ''}>${escapeHtml(track.title)}${track.missing ? ' · FILE DA COLLEGARE' : ''}</option>`).join('')}</select>
        <div class="button-editor-actions"><button type="button" class="small-btn" id="edit-selected-track">MODIFICA BRANO</button><button type="button" class="small-btn" id="import-pad-track">IMPORTA / SOSTITUISCI BRANO</button></div>
        <p class="hint">Modifica taglio, fade-in, fade-out e guadagno del brano senza uscire dal configuratore del tasto.</p>
      </div>
      <div class="field full" id="pad-playlist-field"><label>PLAYLIST</label><select id="edit-pad-playlist"><option value="">Seleziona una playlist…</option>${state.playlists.map((playlist) => `<option value="${playlist.id}" ${button.sourceType === 'playlist' && currentSource === playlist.id ? 'selected' : ''}>${escapeHtml(playlist.name)} (${playlist.trackIds.length} brani)</option>`).join('')}</select></div>
      <div class="field"><label>DIMENSIONE</label><select id="edit-pad-size"><option value="normal" ${button.size === 'normal' ? 'selected' : ''}>Standard</option><option value="wide" ${button.size === 'wide' ? 'selected' : ''}>Largo (2 colonne)</option><option value="large" ${button.size === 'large' ? 'selected' : ''}>Grande (2 × 2)</option></select></div>
      <div class="field"><label>GUADAGNO TASTO · 0–200%</label><div class="range-line"><input id="edit-pad-gain" type="range" min="0" max="200" value="${Math.round((button.gain ?? 1) * 100)}"><output id="edit-pad-gain-label">${Math.round((button.gain ?? 1) * 100)}%</output></div></div>
      <div class="field"><label>DURATA FADE OUT ALLO STOP (secondi)</label><input id="edit-pad-stop-fade" type="number" min="0" max="15" step="0.1" value="${Number(button.stopFade ?? state.settings.stopFade)}"></div>
    </div>
    <div class="modal-subhead">COMPORTAMENTO DEL TASTO</div>
    <div class="check-grid">
      <label class="check-line"><input type="checkbox" id="edit-pad-enabled" ${button.enabled !== false ? 'checked' : ''}> Tasto attivo</label>
      <label class="check-line"><input type="checkbox" id="edit-pad-repeat" ${button.repeat ? 'checked' : ''}> Ripeti / loop</label>
      <label class="check-line"><input type="checkbox" id="edit-pad-shuffle" ${button.shuffle ? 'checked' : ''}> Riproduzione casuale</label>
      <label class="check-line"><input type="checkbox" id="edit-pad-continuous" ${button.continuous ? 'checked' : ''}> Continua playlist</label>
      <label class="check-line"><input type="checkbox" id="edit-pad-fade-stop" ${button.fadeOnStop !== false ? 'checked' : ''}> FADE OUT quando fermo questo tasto</label>
      <label class="check-line"><input type="checkbox" id="edit-pad-prevent" ${button.preventReclick !== false ? 'checked' : ''}> Proteggi da tocchi doppi</label>
    </div>
    <div class="field" style="margin-top:12px"><label>INTERVALLO ANTI-DOPPIO TOCCO (ms)</label><input id="edit-pad-delay" type="number" min="0" max="5000" step="50" value="${button.reclickDelay || 850}"></div>
    <p class="hint">Il FADE OUT del tasto si applica quando lo fermi manualmente. Il fade-out del singolo brano a fine riproduzione si imposta in MODIFICA BRANO.</p>
  `, {wide: true, fullscreen: true, footerHtml: `${button.sourceType && button.sourceId ? '<button class="btn btn-quiet modal-actions-left" id="queue-this-pad">AGGIUNGI ALLA CODA</button>' : ''}<button class="btn btn-quiet" id="duplicate-pad">DUPLICA TASTO</button><button class="btn btn-danger" id="delete-any-pad">ELIMINA TASTO</button><button class="btn btn-quiet" data-close-modal>ANNULLA</button><button class="btn btn-primary" id="save-pad-edit">SALVA TASTO</button>`});
  const padColorInput = $('#edit-pad-color', modal);
  const refreshPadColorSelection = () => {
    const selected = normalizeHexColor(padColorInput.value);
    $$('.pad-color-swatch', modal).forEach((swatch) => {
      const active = normalizeHexColor(swatch.dataset.padColor) === selected;
      swatch.classList.toggle('selected', active);
      swatch.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };
  $$('.pad-color-swatch', modal).forEach((swatch) => swatch.addEventListener('click', () => {
    padColorInput.value = normalizeHexColor(swatch.dataset.padColor);
    refreshPadColorSelection();
  }));
  padColorInput.addEventListener('input', refreshPadColorSelection);
  padColorInput.addEventListener('change', refreshPadColorSelection);
  refreshPadColorSelection();

  const typeSelect = $('#edit-pad-type', modal);
  const trackSelect = $('#edit-pad-track', modal);
  const updateSourceFields = () => {
    $('#pad-track-field', modal).classList.toggle('hidden', typeSelect.value !== 'track');
    $('#pad-playlist-field', modal).classList.toggle('hidden', typeSelect.value !== 'playlist');
    $('#edit-selected-track', modal).disabled = typeSelect.value !== 'track' || !trackSelect.value;
  };
  typeSelect.addEventListener('change', updateSourceFields);
  trackSelect.addEventListener('change', updateSourceFields);
  updateSourceFields();
  const padGain = $('#edit-pad-gain', modal);
  padGain?.addEventListener('input', () => { $('#edit-pad-gain-label', modal).textContent = `${padGain.value}%`; });
  $('#queue-this-pad', modal)?.addEventListener('click', () => { addToQueue(button.id); closeModal(); });
  $('#edit-selected-track', modal).addEventListener('click', async () => {
    if (typeSelect.value !== 'track' || !trackSelect.value) return toast('Seleziona prima un brano.', 'error');
    if (!applyButtonEditorForm(button, modal)) return;
    await persist();
    closeModal();
    openTrackEditor(button.sourceId, button.id);
  });
  $('#import-pad-track', modal).addEventListener('click', () => {
    const picker = $('#pad-audio-file-picker');
    picker.onchange = async (event) => {
      const ids = await importFiles(event.target.files, {render: false, notify: false});
      event.target.value = '';
      if (ids.length) {
        const added = ids.map((id) => getTrack(id)).filter(Boolean);
        added.forEach((track) => trackSelect.add(new Option(track.title, track.id)));
        typeSelect.value = 'track';
        trackSelect.value = ids[0];
        updateSourceFields();
        toast(`${ids.length} brani aggiunti alla libreria. Premi SALVA TASTO per confermare l'associazione.`, 'success');
        renderLibrary();
      }
    };
    picker.click();
  });
  $('#save-pad-edit', modal).addEventListener('click', async () => {
    if (!applyButtonEditorForm(button, modal)) return;
    const preset = presetContainingButton(button.id);
    sortPresetButtonsByType(preset);
    if (!button.enabled && players.has(button.id)) stopChannel(players.get(button.id), button.fadeOnStop ? button.stopFade : 0);
    await persist(); closeModal(); renderAll(); toast('Tasto aggiornato.', 'success');
  });
  $('#delete-any-pad', modal).addEventListener('click', () => deletePad(button.id));
  $('#duplicate-pad', modal).addEventListener('click', () => duplicatePad(button.id));
}
function addCustomPad(initialType = 'track') {
  const preset = activePreset();
  const nextSlot = Math.max(0, ...preset.buttons.map((button) => Number(button.slot) || 0)) + 1;
  const button = defaultButton(nextSlot); button.custom = true; button.sourceType = initialType === 'playlist' ? 'playlist' : 'track'; button.sourceId = '';
  button.gridPosition = firstFreeGridPosition(preset, padGridGroup(button));
  button.label = initialType === 'playlist' ? 'NUOVO TASTO LIST' : `NUOVO PAD ${preset.buttons.filter((item) => item.custom).length + 1}`;
  preset.buttons.push(button); sortPresetButtonsByType(preset); persist().then(() => { renderBoard(); openButtonEditor(button.id); });
}

function openPlaylistEditor(playlistId = '') {
  const playlist = playlistId ? getPlaylist(playlistId) : null;
  const selectedIds = new Set(playlist?.trackIds || []);
  const modal = openModal(playlist ? 'Modifica playlist' : 'Crea playlist', `
    <div class="field"><label>NOME PLAYLIST</label><input id="edit-playlist-name" maxlength="70" value="${escapeHtml(playlist?.name || '')}" placeholder="es. Riscaldamento pre-partita"></div>
    <div class="field"><label>DESCRIZIONE (opzionale)</label><input id="edit-playlist-description" maxlength="120" value="${escapeHtml(playlist?.description || '')}" placeholder="Musica ingresso e riscaldamento"></div>
    <div class="playlist-add-audio-row"><div class="modal-subhead">BRANI DELLA PLAYLIST · MASSIMO ${MAX_PLAYLIST_TRACKS}</div><button type="button" class="small-btn" id="playlist-import-audio">＋ AGGIUNGI FILE AUDIO</button></div>
    <div class="field"><input id="playlist-track-search" placeholder="Filtra brani per nome…"></div>
    <div class="track-pick-list" id="playlist-track-picks"></div>
    <div class="hint" id="playlist-selected-count" style="margin-top:8px">${selectedIds.size} brani selezionati</div>
    <div class="modal-subhead">RIPRODUZIONE</div>
    <div class="check-grid">
      <label class="check-line"><input type="checkbox" id="edit-playlist-shuffle" ${playlist?.shuffle ? 'checked' : ''}> Riproduzione casuale</label>
      <label class="check-line"><input type="checkbox" id="edit-playlist-repeat" ${playlist?.repeat ? 'checked' : ''}> Ripeti playlist</label>
      <label class="check-line"><input type="checkbox" id="edit-playlist-continuous" ${playlist?.continuous ? 'checked' : ''}> Ripetizione continua</label>
      <label class="check-line"><input type="checkbox" id="edit-playlist-no-duplicates" ${playlist?.preventDuplicates !== false ? 'checked' : ''}> Evita duplicati</label>
    </div>
    <p class="hint">Puoi selezionare brani già presenti nella libreria oppure aggiungere nuovi file audio direttamente da questa schermata. I nuovi file vengono salvati nella libreria locale e inseriti automaticamente nella playlist.</p>
  `, {wide: true, footerHtml: '<button class="btn btn-quiet" data-close-modal>ANNULLA</button><button class="btn btn-primary" id="save-playlist">SALVA PLAYLIST</button>'});

  const renderTrackPicks = () => {
    const picks = $('#playlist-track-picks', modal);
    const query = ($('#playlist-track-search', modal).value || '').trim().toLowerCase();
    const tracks = state.tracks.filter((track) => !query || `${track.title} ${track.originalName || ''}`.toLowerCase().includes(query));
    picks.innerHTML = tracks.map((track) => `<label class="track-pick"><input type="checkbox" value="${track.id}" ${selectedIds.has(track.id) ? 'checked' : ''}><span>${escapeHtml(track.title)}${track.missing ? ' · DA COLLEGARE' : ''}</span><small>${formatTime(track.duration || 0)}</small></label>`).join('') || '<div class="hint" style="padding:8px">Nessun brano trovato. Usa AGGIUNGI FILE AUDIO per importarne uno.</div>';
    $('#playlist-selected-count', modal).textContent = `${selectedIds.size} / ${MAX_PLAYLIST_TRACKS} brani selezionati`;
  };
  renderTrackPicks();
  $('#playlist-track-picks', modal).addEventListener('change', (event) => {
    const input = event.target.closest('input[type="checkbox"]');
    if (!input) return;
    if (input.checked) selectedIds.add(input.value); else selectedIds.delete(input.value);
    $('#playlist-selected-count', modal).textContent = `${selectedIds.size} / ${MAX_PLAYLIST_TRACKS} brani selezionati`;
  });
  $('#playlist-track-search', modal).addEventListener('input', renderTrackPicks);
  $('#playlist-import-audio', modal).addEventListener('click', () => {
    const picker = $('#playlist-audio-file-picker');
    picker.onchange = async (event) => {
      const ids = await importFiles(event.target.files, {render: false, notify: false});
      event.target.value = '';
      if (ids.length) {
        ids.forEach((id) => selectedIds.add(id));
        renderTrackPicks();
        renderLibrary();
        toast(`${ids.length} nuovi brani importati e aggiunti alla playlist.`, 'success');
      }
    };
    picker.click();
  });
  $('#save-playlist', modal).addEventListener('click', async () => {
    const name = $('#edit-playlist-name', modal).value.trim();
    if (!name) return toast('Inserisci il nome della playlist.', 'error');
    const selected = [...selectedIds];
    if (selected.length > MAX_PLAYLIST_TRACKS) return toast(`Massimo ${MAX_PLAYLIST_TRACKS} brani per playlist.`, 'error');
    const data = {
      name, description: $('#edit-playlist-description', modal).value.trim(), trackIds: selected,
      shuffle: $('#edit-playlist-shuffle', modal).checked,
      repeat: $('#edit-playlist-repeat', modal).checked,
      continuous: $('#edit-playlist-continuous', modal).checked,
      preventDuplicates: $('#edit-playlist-no-duplicates', modal).checked
    };
    if (data.preventDuplicates) data.trackIds = [...new Set(data.trackIds)];
    if (playlist) Object.assign(playlist, data); else state.playlists.push({id: uid('playlist'), ...data});
    await persist(); closeModal(); renderAll(); toast('Playlist salvata.', 'success');
  });
}
async function deletePlaylist(playlistId) {
  const playlist = getPlaylist(playlistId); if (!playlist) return;
  if (!await confirmDialog('Eliminare la playlist?', 'I file audio restano nella libreria. I pad associati alla playlist dovranno essere riprogrammati.')) return;
  state.playlists = state.playlists.filter((p) => p.id !== playlistId);
  state.presets.forEach((preset) => preset.buttons.forEach((button) => { if (button.sourceType === 'playlist' && button.sourceId === playlistId) { button.sourceType = ''; button.sourceId = ''; } }));
  await persist(); renderAll();
}

function openPresetEditor(presetId = '') {
  const preset = presetId ? state.presets.find((item) => item.id === presetId) : null;
  const modal = openModal(preset ? 'Modifica preset' : 'Crea preset', `
    <div class="field"><label>NOME PRESET</label><input id="edit-preset-name" maxlength="50" value="${escapeHtml(preset?.name || '')}" placeholder="es. Campionato U14"></div>
    <div class="form-grid">
      <div class="field"><label>COLORE TITOLO</label><input type="color" id="edit-preset-title-color" value="${preset?.titleColor || '#f2f5f8'}"></div>
      <div class="field"><label>COLORE / TEMA</label><input type="color" id="edit-preset-theme" value="${preset?.theme || '#182838'}"></div>
    </div>
    <div class="field"><label>LOGO SQUADRA</label><div style="display:flex;align-items:center;gap:10px"><button type="button" class="small-btn" id="choose-preset-logo">SCEGLI IMMAGINE</button><span class="hint" id="preset-logo-state">${preset?.logoData ? 'Logo caricato' : 'Nessun logo'}</span></div></div>
    ${preset?.logoData ? `<img src="${preset.logoData}" alt="Logo preset" style="max-width:95px;max-height:75px;object-fit:contain;background:#fff;border-radius:7px;padding:4px">` : ''}
    <div class="check-grid"><label class="check-line"><input type="checkbox" id="edit-preset-enabled" ${preset?.enabled !== false ? 'checked' : ''}> Preset disponibile nel menu</label></div>
    <p class="hint">I nuovi preset vengono creati vuoti: attiva MODIFICA nella soundboard e usa NUOVO PAD per aggiungere soltanto i pulsanti che ti servono. I file e le playlist sono condivisi nella libreria audio locale.</p>
    <input id="preset-logo-data" type="hidden" value="${escapeHtml(preset?.logoData || '')}">
  `, {footerHtml: '<button class="btn btn-quiet" data-close-modal>ANNULLA</button><button class="btn btn-primary" id="save-preset">SALVA PRESET</button>'});
  $('#choose-preset-logo', modal).addEventListener('click', () => {
    $('#image-file-picker').onchange = async (event) => {
      const file = event.target.files?.[0]; if (!file) return;
      const data = await fileToDataUrl(file);
      $('#preset-logo-data', modal).value = data;
      $('#preset-logo-state', modal).textContent = file.name;
      event.target.value = '';
    };
    $('#image-file-picker').click();
  });
  $('#save-preset', modal).addEventListener('click', async () => {
    const name = $('#edit-preset-name', modal).value.trim(); if (!name) return toast('Inserisci un nome per il preset.', 'error');
    const data = {
      name, titleColor: $('#edit-preset-title-color', modal).value,
      theme: $('#edit-preset-theme', modal).value, logoData: $('#preset-logo-data', modal).value,
      enabled: $('#edit-preset-enabled', modal).checked
    };
    if (preset) {
      Object.assign(preset, data);
      if (!preset.enabled && state.activePresetId === preset.id) {
        const fallbackPreset = state.presets.find((item) => item.enabled && item.id !== preset.id);
        if (fallbackPreset) state.activePresetId = fallbackPreset.id;
        else preset.enabled = true;
      }
    } else {
      const created = {id: uid('preset'), ...data, background: 'court', allowEmptyPads: true, buttons: []};
      state.presets.push(created); state.activePresetId = created.id;
    }
    await persist(); closeModal(); renderAll(); toast('Preset salvato.', 'success');
  });
}
async function clonePreset(presetId) {
  const source = state.presets.find((item) => item.id === presetId); if (!source) return;
  const copy = clone(source); copy.id = uid('preset'); copy.name = `${source.name} (copia)`;
  copy.buttons = copy.buttons.map((button) => ({...button, id: uid('pad'), usedCount: 0, lastUsed: null}));
  state.presets.push(copy); await persist(); renderAll(); toast('Preset duplicato.');
}

function openQueueManager() {
  const modal = openModal('Coda di riproduzione', state.queue.length ? `<div class="track-pick-list">${state.queue.map((item, index) => `<div class="track-pick"><span>${index + 1}. ${escapeHtml(item.label)}</span><button class="small-btn danger" data-queue-delete="${item.id}">RIMUOVI</button></div>`).join('')}</div>` : '<p class="hint">La coda è vuota. Apri il menu di un pad e scegli "Aggiungi alla coda".</p>', {footerHtml: '<button class="btn btn-quiet" data-close-modal>CHIUDI</button><button class="btn btn-primary" id="queue-clear-modal">SVUOTA CODA</button>'});
  $$('[data-queue-delete]', modal).forEach((button) => button.addEventListener('click', async () => {
    state.queue = state.queue.filter((item) => item.id !== button.dataset.queueDelete); await persist(); openQueueManager(); renderAll();
  }));
  $('#queue-clear-modal', modal).addEventListener('click', async () => { state.queue = []; await persist(); closeModal(); renderAll(); });
}

function openPluginsManager() {
  const p = state.settings.plugins;
  const modal = openModal('Plugin e widget', `
    <div class="modal-note">I widget vengono visualizzati nella colonna laterale quando lo spazio è disponibile. Alcune funzionalità web possono dipendere dal sito incorporato.</div>
    <div class="plugin-grid">
      <button class="plugin-tile ${p.browser ? 'selected' : ''}" data-plugin="browser"><span class="plugin-symbol">◎</span><span><strong>Mini web browser</strong><small>Pagina web personalizzata</small></span></button>
      <button class="plugin-tile ${p.notes ? 'selected' : ''}" data-plugin="notes"><span class="plugin-symbol">✎</span><span><strong>Notepad</strong><small>Appunti rapidi per la partita</small></span></button>
      <button class="plugin-tile ${p.image ? 'selected' : ''}" data-plugin="image"><span class="plugin-symbol">▧</span><span><strong>Immagine personalizzata</strong><small>Logo o grafica evento</small></span></button>
    </div>
    <p class="hint" style="margin-top:12px">Nota: i browser Android non consentono a una PWA di silenziare la suoneria o i suoni di sistema; questa funzione richiede un'app nativa con autorizzazioni specifiche.</p>
  `, {footerHtml: '<button class="btn btn-quiet" data-close-modal>CHIUDI</button><button class="btn btn-primary" id="save-plugins">APPLICA</button>'});
  const draft = {...p};
  $$('[data-plugin]', modal).forEach((tile) => tile.addEventListener('click', () => {
    const key = tile.dataset.plugin; draft[key] = !draft[key]; tile.classList.toggle('selected', draft[key]);
  }));
  $('#save-plugins', modal).addEventListener('click', async () => {
    state.settings.plugins = draft;
    if (draft.image && !state.settings.customImage) {
      closeModal(); openImagePluginPicker(); return;
    }
    await persist(); closeModal(); renderAll(); toast('Widget aggiornati.');
  });
}
function openImagePluginPicker() {
  $('#image-file-picker').onchange = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    state.settings.customImage = await fileToDataUrl(file); await persist(); renderAll(); event.target.value = '';
  };
  $('#image-file-picker').click();
}
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
  });
}
function openBrowserUrlEditor() {
  const modal = openModal('Indirizzo web del widget', `<div class="field"><label>URL HTTPS</label><input id="browser-url-input" type="url" value="${escapeHtml(state.settings.browserUrl)}" placeholder="https://example.com"></div><p class="hint">Alcuni siti impediscono l'apertura in un riquadro incorporato. In quel caso usa il pulsante Apri in una nuova scheda del widget.</p>`, {footerHtml: '<button class="btn btn-quiet" data-close-modal>ANNULLA</button><button class="btn btn-primary" id="save-browser-url">SALVA</button>'});
  $('#save-browser-url', modal).addEventListener('click', async () => {
    const url = escapeUrl($('#browser-url-input', modal).value);
    if (!url) return toast('Inserisci un URL http o https valido.', 'error');
    state.settings.browserUrl = url; await persist(); closeModal(); renderAll();
  });
}
function openSettings() {
  const modal = openModal('Impostazioni globali', `
    <div class="modal-subhead" style="margin-top:0">RIPRODUZIONE</div>
    <div class="form-grid">
      <div class="field"><label>FADE MANUALE PREDEFINITO (s)</label><input id="setting-fade" type="number" min="0.1" max="30" step="0.1" value="${state.settings.defaultFade}"></div>
      <div class="field"><label>FADE ON-STOP PREDEFINITO (s)</label><input id="setting-stop-fade" type="number" min="0" max="15" step="0.1" value="${state.settings.stopFade}"></div>
      <div class="field"><label>ANTI-DOPPIO TOCCO (ms)</label><input id="setting-reclick" type="number" min="0" max="5000" step="50" value="${state.settings.reclickDelay}"></div>
      <div class="field"><label>TRASPARENZA PULSANTI (%)</label><input id="setting-button-alpha" type="number" min="30" max="100" value="${state.settings.buttonTransparency}"></div>
      <div class="field"><label>TRASPARENZA WIDGET (%)</label><input id="setting-plugin-alpha" type="number" min="30" max="100" value="${state.settings.pluginTransparency}"></div>
    </div>
    <div class="check-grid"><label class="check-line"><input type="checkbox" id="setting-prevent-reclick" ${state.settings.preventReclick ? 'checked' : ''}> Proteggi da tocchi accidentali</label></div>
    <div class="modal-subhead">ARCHIVIO E PRIVACY</div>
    <div class="modal-note">I preset, le playlist, le impostazioni e i file audio sono conservati nel database locale di questo browser/dispositivo. Non vengono caricati su un server. Cancella i dati del browser o disinstalla l'app solo dopo aver esportato un backup.</div>
    <p class="hint">Il browser non permette a questa versione di silenziare la suoneria/sistema, controllare il volume fisico Android o garantire la riproduzione quando il sistema sospende l'app in background.</p>
  `, {footerHtml: '<button class="btn btn-quiet" data-close-modal>ANNULLA</button><button class="btn btn-primary" id="save-settings">SALVA IMPOSTAZIONI</button>'});
  $('#save-settings', modal).addEventListener('click', async () => {
    state.settings.defaultFade = Math.max(.1, Number($('#setting-fade', modal).value) || 1.8);
    state.settings.stopFade = Math.max(0, Number($('#setting-stop-fade', modal).value) || 0);
    state.settings.reclickDelay = Math.max(0, Number($('#setting-reclick', modal).value) || 0);
    state.settings.buttonTransparency = Math.min(100, Math.max(30, Number($('#setting-button-alpha', modal).value) || 100));
    state.settings.pluginTransparency = Math.min(100, Math.max(30, Number($('#setting-plugin-alpha', modal).value) || 100));
    state.settings.preventReclick = $('#setting-prevent-reclick', modal).checked;
    await persist(); closeModal(); renderAll(); toast('Impostazioni salvate.');
  });
}

// ZIP backups keep audio as binary entries instead of expanding every file to base64.
// This avoids huge temporary strings and the memory spikes that could crash Chrome on Android.
const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();
function zipU16(view, offset, value) { view.setUint16(offset, value & 0xFFFF, true); }
function zipU32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }
async function blobCrc32(blob, onProgress) {
  let crc = 0xFFFFFFFF;
  const chunkSize = 1024 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const bytes = new Uint8Array(await blob.slice(offset, Math.min(blob.size, offset + chunkSize)).arrayBuffer());
    for (let i = 0; i < bytes.length; i++) crc = ZIP_CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    if (onProgress) onProgress(Math.min(blob.size, offset + bytes.length));
    // Yield to the browser so the UI remains responsive on large libraries.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function zipEntryName(name) { return new TextEncoder().encode(String(name).replace(/\\/g, '/')); }
async function createStoredZip(entries, onProgress) {
  const parts = [];
  const central = [];
  let localOffset = 0;
  const dosDate = 0x0021; // 1980-01-01, valid ZIP baseline
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const nameBytes = zipEntryName(entry.name);
    const blob = entry.blob instanceof Blob ? entry.blob : new Blob([entry.blob]);
    if (blob.size > 0xFFFFFFFF) throw new Error(`Il file ${entry.name} supera il limite ZIP di 4 GB.`);
    const crc = await blobCrc32(blob);
    const size = blob.size;
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    zipU32(lv, 0, 0x04034B50); zipU16(lv, 4, 20); zipU16(lv, 6, 0x0800); zipU16(lv, 8, 0);
    zipU16(lv, 10, 0); zipU16(lv, 12, dosDate); zipU32(lv, 14, crc); zipU32(lv, 18, size); zipU32(lv, 22, size);
    zipU16(lv, 26, nameBytes.length); zipU16(lv, 28, 0); local.set(nameBytes, 30);
    parts.push(local, blob);

    const dir = new Uint8Array(46 + nameBytes.length);
    const dv = new DataView(dir.buffer);
    zipU32(dv, 0, 0x02014B50); zipU16(dv, 4, 20); zipU16(dv, 6, 20); zipU16(dv, 8, 0x0800); zipU16(dv, 10, 0);
    zipU16(dv, 12, 0); zipU16(dv, 14, dosDate); zipU32(dv, 16, crc); zipU32(dv, 20, size); zipU32(dv, 24, size);
    zipU16(dv, 28, nameBytes.length); zipU16(dv, 30, 0); zipU16(dv, 32, 0); zipU16(dv, 34, 0); zipU16(dv, 36, 0);
    zipU32(dv, 38, 0); zipU32(dv, 42, localOffset); dir.set(nameBytes, 46); central.push(dir);
    localOffset += local.length + size;
    if (localOffset > 0xFFFFFFFF) throw new Error('Il backup supera 4 GB: occorre esportare una libreria più piccola.');
    onProgress?.(index + 1, entries.length, entry.name);
  }
  const centralOffset = localOffset;
  let centralSize = 0;
  for (const part of central) { parts.push(part); centralSize += part.length; }
  if (entries.length > 0xFFFF || centralSize > 0xFFFFFFFF) throw new Error('Il backup contiene troppi elementi per il formato ZIP standard.');
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  zipU32(ev, 0, 0x06054B50); zipU16(ev, 4, 0); zipU16(ev, 6, 0); zipU16(ev, 8, entries.length); zipU16(ev, 10, entries.length);
  zipU32(ev, 12, centralSize); zipU32(ev, 16, centralOffset); zipU16(ev, 20, 0); parts.push(end);
  return new Blob(parts, {type: 'application/zip'});
}
function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + 0x8000)));
  return btoa(binary);
}
async function deliverBackup(blob, filename) {
  const bridge = window.CourtSideNative;
  if (bridge && typeof bridge.isNativeApp === 'function' && bridge.isNativeApp()
      && typeof bridge.beginExport === 'function' && typeof bridge.appendExportChunk === 'function' && typeof bridge.finishExport === 'function') {
    if (!bridge.beginExport(filename, 'application/zip')) throw new Error('Android non è riuscito a creare il file nella cartella Download/CourtSide.');
    try {
      const chunkSize = 256 * 1024;
      for (let offset = 0; offset < blob.size; offset += chunkSize) {
        const bytes = new Uint8Array(await blob.slice(offset, Math.min(blob.size, offset + chunkSize)).arrayBuffer());
        if (!bridge.appendExportChunk(bytesToBase64(bytes))) throw new Error('Errore durante la scrittura del backup su Android.');
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (!bridge.finishExport()) throw new Error('Non è stato possibile completare il backup Android.');
      return;
    } catch (error) {
      try { bridge.cancelExport?.(); } catch (_) {}
      throw error;
    }
  }
  downloadBlob(blob, filename);
}
async function exportBackup() {
  const originalLabel = $('#backup-export')?.textContent;
  try {
    const tracks = Array.isArray(state.tracks) ? state.tracks : [];
    toast(`Preparazione backup: controllo ${tracks.length} riferimenti audio…`);
    const audioEntries = [];
    const audioFiles = [];
    const includedKeys = new Set();
    const missingAudio = [];
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      const key = track.audioKey;
      if (!key || includedKeys.has(key)) continue;
      includedKeys.add(key);
      const media = await dbGet('audio', key);
      if (!media) { missingAudio.push({audioKey: key, title: track.title || track.originalName || key}); continue; }
      const extension = (String(track.originalName || track.title || 'audio').match(/\.([a-z0-9]{2,5})$/i)?.[1] || (media.type?.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '') || 'bin').toLowerCase();
      const path = `audio/${String(audioEntries.length + 1).padStart(4, '0')}-${String(key).replace(/[^a-z0-9_-]/gi, '_')}.${extension}`;
      audioEntries.push({name: path, blob: media});
      audioFiles.push({audioKey: key, path, type: media.type || track.type || 'application/octet-stream', size: media.size});
      if ((i + 1) % 8 === 0) {
        toast(`Preparazione backup: ${audioFiles.length} file audio pronti su ${tracks.length}…`);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const manifest = {
      app: 'CourtSide Soundboard', format: 'courtside-backup-archive', formatVersion: 1,
      version: APP_VERSION, exportedAt: new Date().toISOString(), state: clone(state),
      audioFiles, missingAudio
    };
    const manifestBlob = new Blob([JSON.stringify(manifest)], {type: 'application/json'});
    const entries = [{name: 'manifest.json', blob: manifestBlob}, ...audioEntries];
    toast(`Creazione archivio ZIP: ${audioEntries.length} file audio…`);
    const zipBlob = await createStoredZip(entries, (done, total, name) => {
      if (done === total || done % 5 === 0) toast(`Preparazione archivio: ${done}/${total} · ${name}`);
    });
    const date = new Date().toISOString().slice(0, 10);
    const filename = `courtside-backup-${date}.zip`;
    await deliverBackup(zipBlob, filename);
    const omitted = missingAudio.length ? ` · ${missingAudio.length} file non trovati` : '';
    toast(`Backup creato · ${formatBytes(zipBlob.size)} · ${audioEntries.length} file audio${omitted}`, 'success');
  } catch (error) {
    try { window.CourtSideNative?.cancelExport?.(); } catch (_) {}
    console.error('Backup non riuscito', error);
    toast(`Backup non riuscito: ${error.message || 'errore inatteso'}`, 'error');
  } finally {
    const button = $('#backup-export');
    if (button && originalLabel) button.textContent = originalLabel;
  }
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.rel = 'noopener';
  document.body.append(anchor); anchor.click(); anchor.remove();
  // Leave the object URL alive while Android/Chrome starts a large download.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function findZipEnd(file) {
  const tailSize = Math.min(file.size, 65557);
  const start = file.size - tailSize;
  const tail = new DataView(await file.slice(start).arrayBuffer());
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054B50) return {view: tail, offset: i, absoluteOffset: start + i};
  }
  throw new Error('Archivio ZIP non valido o incompleto (indice finale non trovato).');
}
async function readZipDirectory(file) {
  const end = await findZipEnd(file);
  const v = end.view, p = end.offset;
  const totalEntries = v.getUint16(p + 10, true);
  const centralSize = v.getUint32(p + 12, true);
  const centralOffset = v.getUint32(p + 16, true);
  if (centralOffset + centralSize > file.size) throw new Error('Indice ZIP danneggiato.');
  const central = new DataView(await file.slice(centralOffset, centralOffset + centralSize).arrayBuffer());
  const decoder = new TextDecoder('utf-8');
  const entries = new Map();
  let offset = 0;
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > central.byteLength || central.getUint32(offset, true) !== 0x02014B50) throw new Error('Elenco dei file ZIP danneggiato.');
    const flags = central.getUint16(offset + 8, true);
    const method = central.getUint16(offset + 10, true);
    const crc = central.getUint32(offset + 16, true);
    const compressedSize = central.getUint32(offset + 20, true);
    const uncompressedSize = central.getUint32(offset + 24, true);
    const nameLength = central.getUint16(offset + 28, true);
    const extraLength = central.getUint16(offset + 30, true);
    const commentLength = central.getUint16(offset + 32, true);
    const localOffset = central.getUint32(offset + 42, true);
    if (offset + 46 + nameLength + extraLength + commentLength > central.byteLength) throw new Error('Nome file ZIP non valido.');
    const name = decoder.decode(new Uint8Array(central.buffer, central.byteOffset + offset + 46, nameLength));
    if ((flags & 1) !== 0) throw new Error('Il backup ZIP è protetto da password e non può essere importato.');
    if (method !== 0) throw new Error('Formato ZIP non supportato: usa un backup creato da CourtSide 2.4.0 o successiva.');
    entries.set(name, {name, method, crc, compressedSize, uncompressedSize, localOffset});
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
async function readZipEntryBlob(file, entry, mimeType = 'application/octet-stream') {
  const header = new DataView(await file.slice(entry.localOffset, entry.localOffset + 30).arrayBuffer());
  if (header.byteLength < 30 || header.getUint32(0, true) !== 0x04034B50) throw new Error(`Intestazione ZIP non valida: ${entry.name}`);
  const nameLength = header.getUint16(26, true);
  const extraLength = header.getUint16(28, true);
  const dataStart = entry.localOffset + 30 + nameLength + extraLength;
  const blob = file.slice(dataStart, dataStart + entry.compressedSize, mimeType);
  if (blob.size !== entry.uncompressedSize) throw new Error(`Dimensione non corretta per ${entry.name}.`);
  const crc = await blobCrc32(blob);
  if (crc !== entry.crc) throw new Error(`Verifica integrità fallita per ${entry.name}. Il backup potrebbe essere incompleto.`);
  return blob;
}
async function importZipBackup(file) {
  const entries = await readZipDirectory(file);
  const manifestEntry = entries.get('manifest.json');
  if (!manifestEntry) throw new Error('Nel backup ZIP manca manifest.json.');
  const manifestBlob = await readZipEntryBlob(file, manifestEntry, 'application/json');
  const backup = JSON.parse(await manifestBlob.text());
  if (backup.app !== 'CourtSide Soundboard' || backup.format !== 'courtside-backup-archive' || backup.formatVersion !== 1 || !backup.state || !Array.isArray(backup.state.tracks) || !Array.isArray(backup.audioFiles)) {
    throw new Error('Backup ZIP non riconosciuto o versione non supportata.');
  }
  if (!backup.state.presets?.length) throw new Error('Il backup non contiene preset.');
  const count = backup.audioFiles.length;
  if (!await confirmDialog('Ripristinare il backup?', `Verranno ripristinati preset, playlist, impostazioni e ${count} file audio. I dati correnti della configurazione verranno sostituiti.`)) return;
  const inserted = [];
  try {
    for (let i = 0; i < backup.audioFiles.length; i++) {
      const item = backup.audioFiles[i];
      const entry = entries.get(item.path);
      if (!entry) throw new Error(`Nel backup manca il file audio ${item.path}.`);
      const blob = await readZipEntryBlob(file, entry, item.type || 'application/octet-stream');
      await dbPut('audio', blob, item.audioKey);
      inserted.push(item.audioKey);
      if ((i + 1) % 4 === 0 || i + 1 === count) {
        toast(`Ripristino audio: ${i + 1}/${count}…`);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    state = backup.state;
    state.activePresetId = state.presets.some((preset) => preset.id === state.activePresetId) ? state.activePresetId : state.presets[0].id;
    await persist();
    closeModal(); renderAll();
    const missing = backup.missingAudio?.length || 0;
    toast(`Backup ripristinato · ${count} file audio${missing ? ` · ${missing} file erano già mancanti` : ''}`, 'success');
  } catch (error) {
    console.error('Ripristino ZIP non riuscito', error);
    throw error;
  }
}
function base64ToBlob(base64, type = 'application/octet-stream') {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], {type});
}
async function importBackup(file) {
  try {
    if (file.name?.toLowerCase().endsWith('.zip') || file.type === 'application/zip') {
      await importZipBackup(file);
      return;
    }
    const backup = JSON.parse(await file.text());
    if (backup.app !== 'CourtSide Soundboard' || !backup.state || !Array.isArray(backup.tracks)) throw new Error('File di backup non riconosciuto.');
    if (!await confirmDialog('Ripristinare il backup?', 'I dati correnti di CourtSide su questo dispositivo verranno sostituiti dai dati del backup.')) return;
    const restored = backup.state;
    for (const item of restored.tracks || []) {
      const entry = backup.tracks.find((candidate) => candidate.id === item.id);
      if (entry?.audioBase64) await dbPut('audio', base64ToBlob(entry.audioBase64, item.type), item.audioKey);
    }
    state = restored;
    if (!state.presets?.length) throw new Error('Il backup non contiene preset.');
    state.activePresetId = state.presets.some((p) => p.id === state.activePresetId) ? state.activePresetId : state.presets[0].id;
    await persist(); closeModal(); renderAll(); toast('Backup ripristinato correttamente.', 'success');
  } catch (error) { console.error('Backup non riuscito', error); toast(`Ripristino non riuscito: ${error.message}`, 'error'); }
}
function normalizeAudioMatchPath(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\/{2,}/g, '/');
}
function allSportsAudioGroups() {
  const groups = new Map();
  for (const track of state.tracks || []) {
    if (!track.missing || !trackIsAssigned(track.id)) continue;
    if (!groups.has(track.audioKey)) groups.set(track.audioKey, {audioKey: track.audioKey, sourcePath: track.sourcePath || '', filename: track.sourceBasename || track.originalName || track.title, tracks: []});
    groups.get(track.audioKey).tracks.push(track);
  }
  return [...groups.values()];
}
function updateAllSportsLinkerModal(modal) {
  if (!modal) return;
  const groups = allSportsAudioGroups();
  const linked = modal.querySelector('#allsports-linked-count');
  const list = modal.querySelector('#allsports-missing-list');
  const requiredTracks = (state.tracks || []).filter((track) => trackIsAssigned(track.id));
  const linkedVariants = requiredTracks.filter((track) => !track.missing).length;
  if (linked) linked.textContent = `${linkedVariants} varianti collegate · ${groups.length} file fisici ancora necessari`;
  if (list) list.innerHTML = groups.slice(0, 8).map((item) => `<div class="track-pick"><span>${escapeHtml(item.filename)}</span><small>${escapeHtml(item.sourcePath.replace('/storage/emulated/0/', ''))}</small></div>`).join('') + (groups.length > 8 ? `<div class="hint">…e altri ${groups.length - 8} file</div>` : '');
  const done = groups.length === 0;
  const complete = modal.querySelector('#allsports-link-complete');
  if (complete) complete.classList.toggle('hidden', !done);
  const buttons = modal.querySelectorAll('[data-allsports-folder], [data-allsports-download]');
  buttons.forEach((button) => button.disabled = done);
}
async function openAllSportsAudioLinker() {
  const groups = allSportsAudioGroups();
  if (!groups.length) return toast('Tutti i file audio sono già collegati.', 'success');
  const modal = openModal('Collega i brani originali', `
    <div class="modal-note">La configurazione è stata importata. Per i brani in <strong>Music</strong> puoi selezionare la cartella. Se Android non permette di selezionare la cartella <strong>Download</strong>, usa il pulsante dedicato qui sotto e seleziona i brani presenti in Download (anche tutti insieme, se il selettore lo consente). CourtSide li abbinerà solo ai riferimenti di Download, senza confonderli con file omonimi in Music.</div>
    <div class="playlist-card" style="margin-bottom:10px"><div class="card-kicker">STATO IMPORTAZIONE</div><h3 id="allsports-linked-count">${groups.length} file fisici ancora da collegare</h3><div id="allsports-missing-list" class="track-pick-list">${groups.slice(0,8).map((item) => `<div class="track-pick"><span>${escapeHtml(item.filename)}</span><small>${escapeHtml(item.sourcePath.replace('/storage/emulated/0/',''))}</small></div>`).join('')}${groups.length>8?`<div class="hint">…e altri ${groups.length-8} file</div>`:''}</div></div>
    <div class="form-grid">
      <button class="btn btn-primary" type="button" data-allsports-folder>SELEZIONA CARTELLA MUSIC</button>
      <button class="btn btn-quiet" type="button" data-allsports-download>SELEZIONA BRANI DA DOWNLOAD</button>
    </div>
    <p class="hint">Per Download non serve scegliere la cartella: puoi selezionare i file audio uno o più alla volta. Se selezioni un file alla volta, riapri questo pulsante per il successivo. I brani già collegati non verranno duplicati.</p>
    <div id="allsports-link-complete" class="modal-note hidden" style="margin-top:10px">Tutti i file audio sono stati collegati. Puoi chiudere questa finestra e provare i pulsanti.</div>
  `, {footerHtml: '<button class="btn btn-quiet" data-close-modal>CHIUDI</button>'});
  $('[data-allsports-folder]', modal).addEventListener('click', () => $('#allsports-audio-folder-picker').click());
  $('[data-allsports-download]', modal).addEventListener('click', () => $('#allsports-download-file-picker').click());
  updateAllSportsLinkerModal(modal);
}
async function linkAllSportsAudioFiles(fileList, sourceRoot = '') {
  const files = [...(fileList || [])].filter((file) => file && ((file.type || '').startsWith('audio/') || /\.(mp3|wav|m4a|aac|mp4)$/i.test(file.name)));
  if (!files.length) return toast('Non sono stati selezionati file audio.', 'error');
  const allGroups = allSportsAudioGroups();
  const rootKey = normalizeAudioMatchPath(sourceRoot);
  const groups = rootKey
    ? allGroups.filter((group) => normalizeAudioMatchPath(group.sourcePath).includes(`/${rootKey}/`))
    : allGroups;
  if (!groups.length) return toast(rootKey ? `Non risultano file mancanti nella cartella ${sourceRoot}.` : 'Tutti i file audio sono già collegati.', 'success');
  const expectedBasenameCounts = new Map();
  groups.forEach((group) => {
    const key = normalizeAudioMatchPath(group.filename);
    expectedBasenameCounts.set(key, (expectedBasenameCounts.get(key) || 0) + 1);
  });
  const candidates = files.map((file) => ({file, relative: normalizeAudioMatchPath(file.webkitRelativePath || file.name), basename: normalizeAudioMatchPath(file.name)}));
  const usedFiles = new Set();
  let linked = 0;
  for (const group of groups) {
    const basenameKey = normalizeAudioMatchPath(group.filename);
    let matches = [];
    if (rootKey) {
      // When the user explicitly selects files from Download, scope matching to
      // Download references only. This prevents same-named Music files being linked by mistake.
      if ((expectedBasenameCounts.get(basenameKey) || 0) === 1) {
        matches = candidates.filter((candidate) => !usedFiles.has(candidate.file) && candidate.basename === basenameKey);
      }
    } else {
      const expected = normalizeAudioMatchPath(group.sourcePath.replace('/storage/emulated/0/', ''));
      matches = candidates.filter((candidate) => !usedFiles.has(candidate.file) && (expected === candidate.relative || expected.endsWith('/' + candidate.relative) || candidate.relative.endsWith('/' + expected)));
      if (matches.length !== 1 && (expectedBasenameCounts.get(basenameKey) || 0) === 1) {
        matches = candidates.filter((candidate) => !usedFiles.has(candidate.file) && candidate.basename === basenameKey);
      }
    }
    if (matches.length !== 1) continue;
    const file = matches[0].file;
    usedFiles.add(file);
    try {
      await dbPut('audio', file, group.audioKey);
      const duration = await readDurationFallback(file);
      // Aggiorna anche eventuali varianti dello stesso file fisico (stesso audioKey),
      // così i diversi tagli dello stesso brano condividono un solo file locale.
      for (const track of (state.tracks || []).filter((item) => item.audioKey === group.audioKey)) {
        track.missing = false;
        track.size = file.size;
        track.type = file.type || track.type || 'audio/*';
        track.duration = duration || track.duration || 0;
        if (duration && track.trimStart >= duration) track.trimStart = 0;
        if (duration && (track.trimEnd == null || track.trimEnd > duration)) track.trimEnd = duration;
        delete track._buffer;
      }
      linked++;
    } catch (error) {
      toast(`Errore su ${file.name}: ${error.message}`, 'error');
    }
  }
  await persist();
  renderAll();
  const modal = $('#modal-root .modal');
  if (modal) updateAllSportsLinkerModal(modal);
  const stillMissing = allSportsAudioGroups().length;
  toast(`${linked} file collegati. ${stillMissing} ancora da collegare.`, stillMissing ? '' : 'success');
  if (!stillMissing && modal) {
    setTimeout(() => { if ($('#modal-root .modal')) closeModal(); }, 900);
  }
}

async function importAllSportsConfig(file) {
  try {
    const pack = JSON.parse(await file.text());
    if (pack.format !== 'courtside-allsports-import' || pack.version !== 1 || !pack.state?.presets?.length || !Array.isArray(pack.state.tracks) || !Array.isArray(pack.state.playlists)) {
      throw new Error('File di conversione All-Sports non riconosciuto.');
    }
    const hasExistingData = (state.tracks || []).length || (state.playlists || []).length || (state.presets || []).some((preset) => (preset.buttons || []).some((button) => button.sourceId));
    if (hasExistingData && !await confirmDialog('Sostituire la configurazione attuale?', 'Preset, pulsanti e playlist presenti in CourtSide verranno sostituiti con quelli importati.')) return;
    for (const track of (state.tracks || [])) if (track.audioKey) await dbDelete('audio', track.audioKey);
    state = clone(pack.state);
    state.settings ||= freshState().settings;
    state.queue = [];
    state.tracks.forEach((track) => { track.missing = true; track.size = 0; track.duration = 0; delete track._buffer; });
    if (!state.presets.some((preset) => preset.id === state.activePresetId)) state.activePresetId = state.presets[0].id;
    await migrateCleanSoundboard();
    await persist();
    closeModal();
    renderAll();
    const report = pack.report || {};
    toast(`Configurazione importata: ${report.presetCount || state.presets.length} preset, ${report.playlistCount || state.playlists.length} playlist.`, 'success');
    await openAllSportsAudioLinker();
  } catch (error) {
    toast(`Importazione All-Sports non riuscita: ${error.message}`, 'error');
  }
}

function openBackupManager() {
  openModal('Backup / Ripristino', `
    <div class="modal-note">Il backup crea un archivio ZIP con configurazione e file audio originali. I brani vengono inseriti come file binari, senza trasformarli in enormi stringhe JSON: questo riduce i blocchi e gli errori di memoria su Android.</div>
    <div class="playlist-card" style="margin-bottom:10px"><div class="card-kicker">EXPORT</div><h3>Esporta tutti i dati</h3><p>Crea un archivio ZIP con preset, pulsanti, playlist, impostazioni e file audio.</p><div class="playlist-card-actions"><button class="btn btn-primary" id="backup-export">ESPORTA BACKUP</button></div></div>
    <div class="playlist-card"><div class="card-kicker">IMPORT</div><h3>Ripristina da backup</h3><p>Carica un backup ZIP creato da CourtSide 2.4.0 o un vecchio backup JSON.</p><div class="playlist-card-actions"><button class="small-btn" id="backup-import">SCEGLI BACKUP</button></div></div>
    <div class="playlist-card" style="margin-top:10px"><div class="card-kicker">MIGRAZIONE</div><h3>Importa All-Sports Soundboard Pro</h3><p>Carica il file di configurazione convertito dagli XML. Successivamente potrai collegare le cartelle Music e Download del tablet.</p><div class="playlist-card-actions"><button class="btn btn-primary" id="allsports-config-import">IMPORTA CONFIGURAZIONE ALL-SPORTS</button></div></div>
  `, {footerHtml: '<button class="btn btn-quiet" data-close-modal>CHIUDI</button>'});
  $('#backup-export').addEventListener('click', exportBackup);
  $('#backup-import').addEventListener('click', () => { $('#backup-file-picker').onchange = (event) => { const file = event.target.files?.[0]; if (file) importBackup(file); event.target.value = ''; }; $('#backup-file-picker').click(); });
  $('#allsports-config-import').addEventListener('click', () => { $('#allsports-config-picker').onchange = (event) => { const file = event.target.files?.[0]; if (file) importAllSportsConfig(file); event.target.value = ''; }; $('#allsports-config-picker').click(); });
}

function openNotesEditor() {
  const modal = openModal('Note rapide', `<div class="field"><label>APPUNTI PER LA PARTITA</label><textarea id="notes-modal-input" rows="8" placeholder="Scaletta, comunicazioni, promemoria…">${escapeHtml(state.settings.notes || '')}</textarea></div><p class="hint">Le note vengono conservate solo su questo dispositivo e sono incluse nel backup.</p>`, {footerHtml: '<button class="btn btn-quiet" data-close-modal>CHIUDI</button><button class="btn btn-primary" id="save-notes-modal">SALVA NOTE</button>'});
  $('#save-notes-modal', modal).addEventListener('click', async () => { state.settings.notes = $('#notes-modal-input', modal).value; $('#quick-notes').value = state.settings.notes; await persist(); closeModal(); toast('Note salvate.'); });
}
function setAppMenuOpen(open) {
  const menu = $('#app-menu');
  const backdrop = $('#menu-backdrop');
  const toggle = $('#menu-toggle');
  if (!menu || !backdrop || !toggle) return;
  menu.classList.toggle('open', Boolean(open));
  backdrop.classList.toggle('open', Boolean(open));
  menu.setAttribute('aria-hidden', String(!open));
  backdrop.setAttribute('aria-hidden', String(!open));
  toggle.setAttribute('aria-expanded', String(Boolean(open)));
  toggle.setAttribute('aria-label', open ? 'Chiudi menu' : 'Apri menu');
}

function setView(view) {
  currentView = view;
  setAppMenuOpen(false);
  document.querySelector('#app')?.setAttribute('data-active-view', view);
  $$('.view').forEach((element) => element.classList.toggle('active', element.id === `view-${view}`));
  $$('.nav-item[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
  if (view === 'board') renderBoard();
}

function bindEvents() {
  $('#audio-file-picker').addEventListener('change', (event) => { importFiles(event.target.files); event.target.value = ''; });
  $('#add-audio-library').addEventListener('click', () => $('#audio-file-picker').click());
  $('#track-search').addEventListener('input', renderLibrary);
  $('#master-volume').addEventListener('input', (event) => {
    state.settings.masterVolume = Number(event.target.value); updateMasterGain();
    persist();
  });
  $('#mute-toggle').addEventListener('click', () => { state.settings.muted = !state.settings.muted; updateMasterGain(); persist(); });
  $('#fade-all').addEventListener('click', fadeAll);
  $('#edit-toggle').addEventListener('click', () => { editMode = !editMode; renderBoard(); toast(editMode ? 'Modifica attiva: configura e trascina i pad.' : 'Modalità presentazione attiva.'); });
  $('#menu-toggle').addEventListener('click', () => setAppMenuOpen(!$('#app-menu').classList.contains('open')));
  $('#menu-close').addEventListener('click', () => setAppMenuOpen(false));
  $('#menu-backdrop').addEventListener('click', () => setAppMenuOpen(false));
  $('#settings-button').addEventListener('click', () => { setAppMenuOpen(false); openSettings(); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setAppMenuOpen(false); });
  $('#create-playlist').addEventListener('click', () => openPlaylistEditor());
  $('#create-preset').addEventListener('click', () => openPresetEditor());
  $('#clear-queue').addEventListener('click', async () => { state.queue = []; await persist(); renderNowPlaying(); });
  $('#quick-notes').value = state?.settings?.notes || '';
  $('#quick-notes').addEventListener('input', () => { state.settings.notes = $('#quick-notes').value; persist(); });
  $('#prev-preset').addEventListener('click', () => switchPreset(-1));
  $('#next-preset').addEventListener('click', () => switchPreset(1));
  $('#preset-select').addEventListener('change', async (event) => { state.activePresetId = event.target.value; await persist(); renderAll(); });
  $('#install-button').addEventListener('click', async () => {
    if (deferredInstallPrompt) { deferredInstallPrompt.prompt(); await deferredInstallPrompt.userChoice; deferredInstallPrompt = null; $('#install-button').classList.add('hidden'); }
    else toast('Apri il menu di Chrome e scegli “Installa app” o “Aggiungi a schermata Home”.');
  });

  document.addEventListener('click', async (event) => {
    const nav = event.target.closest('[data-view]');
    if (nav) { setAppMenuOpen(false); return setView(nav.dataset.view); }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action) setAppMenuOpen(false);
    if (action === 'queue') return openQueueManager();
    if (action === 'plugins') return openPluginsManager();
    if (action === 'backup') return openBackupManager();
    if (action === 'notes') return openNotesEditor();
    if (action === 'import-audio') return $('#audio-file-picker').click();
    if (action === 'create-playlist') return openPlaylistEditor();
    if (action === 'browser-url') return openBrowserUrlEditor();

    const addCustom = event.target.closest('[data-add-custom-pad]');
    if (addCustom) return addCustomPad(addCustom.dataset.addCustomPad || 'track');
    const padMenu = event.target.closest('[data-pad-menu]');
    if (padMenu) { event.stopPropagation(); return openButtonEditor(padMenu.dataset.padMenu); }
    const pad = event.target.closest('[data-pad-id]');
    if (pad && !padMenu) {
      if (suppressPadClick) { suppressPadClick = false; event.preventDefault(); return; }
      const id = pad.dataset.padId;
      if (editMode) return openButtonEditor(id);
      return startButton(id);
    }
    const trackEdit = event.target.closest('[data-track-edit]'); if (trackEdit) return openTrackEditor(trackEdit.dataset.trackEdit);
    const trackPreview = event.target.closest('[data-track-preview]'); if (trackPreview) return previewTrack(trackPreview.dataset.trackPreview);
    const trackDelete = event.target.closest('[data-track-delete]'); if (trackDelete) return deleteTrack(trackDelete.dataset.trackDelete);
    const playlistEdit = event.target.closest('[data-playlist-edit]'); if (playlistEdit) return openPlaylistEditor(playlistEdit.dataset.playlistEdit);
    const playlistDelete = event.target.closest('[data-playlist-delete]'); if (playlistDelete) return deletePlaylist(playlistDelete.dataset.playlistDelete);
    const playlistPlay = event.target.closest('[data-playlist-play]'); if (playlistPlay) {
      const button = defaultButton(999); button.id = uid('quickplay'); button.custom = true; button.label = getPlaylist(playlistPlay.dataset.playlistPlay)?.name || 'Playlist'; button.sourceType = 'playlist'; button.sourceId = playlistPlay.dataset.playlistPlay; tempButtons.set(button.id, button); setView('board'); await startButton(button.id); return;
    }
    const presetUse = event.target.closest('[data-preset-use]'); if (presetUse) { state.activePresetId = presetUse.dataset.presetUse; await persist(); renderAll(); setView('board'); return; }
    const presetEdit = event.target.closest('[data-preset-edit]'); if (presetEdit) return openPresetEditor(presetEdit.dataset.presetEdit);
    const presetClone = event.target.closest('[data-preset-clone]'); if (presetClone) return clonePreset(presetClone.dataset.presetClone);
    const playerPause = event.target.closest('[data-player-pause]'); if (playerPause) { const p = players.get(playerPause.dataset.playerPause); if (p?.paused) resumeChannel(p); else if (p) pauseChannel(p); return; }
    const playerStop = event.target.closest('[data-player-stop]'); if (playerStop) { const p = players.get(playerStop.dataset.playerStop); if (p) stopChannel(p, .25); return; }
    const queueRemove = event.target.closest('[data-queue-remove]'); if (queueRemove) { state.queue = state.queue.filter((item) => item.id !== queueRemove.dataset.queueRemove); await persist(); renderNowPlaying(); return; }
  });

  // Short tap = play/stop (or opens the editor in MODIFICA); long press then drag = move to an exact fixed grid cell.
  const grid = $('#soundboard-grid');
  const LONG_PRESS_MS = 800;
  const MOVE_CANCEL_PX = 12;
  let holdState = null;
  let holdTimer = 0;
  let clickSuppressionTimer = 0;

  const clearHoldVisuals = () => {
    grid.querySelectorAll('.long-press-armed,.drop-target,.drop-before,.drop-after,.drop-slot-target,.invalid-drop-target')
      .forEach((node) => node.classList.remove('long-press-armed', 'drop-target', 'drop-before', 'drop-after', 'drop-slot-target', 'invalid-drop-target'));
    grid.querySelectorAll('.pad-grid-drag-active').forEach((node) => node.classList.remove('pad-grid-drag-active'));
  };
  const removeSpareDropSlots = () => grid.querySelectorAll('.pad-drag-spare-slot').forEach((node) => node.remove());
  const clearHoldState = () => {
    clearHoldVisuals();
    removeSpareDropSlots();
  };
  const addSpareDropSlots = (groupName) => {
    const groupGrid = grid.querySelector(`[data-pad-grid-group="${groupName}"]`);
    if (!groupGrid) return;
    groupGrid.classList.add('pad-grid-drag-active');
    const columns = getPadGridColumns();
    const occupiedPads = [...groupGrid.querySelectorAll('[data-pad-id][data-grid-position]')];
    const maxPosition = occupiedPads.reduce((max, pad) => Math.max(max, Number(pad.dataset.gridPosition) || 0), -1);
    const lastRow = Math.max(0, Math.floor(Math.max(0, maxPosition) / columns));
    const endPosition = (lastRow + 2) * columns - 1; // finish the current row and expose one full row after it
    for (let position = 0; position <= endPosition; position += 1) {
      if (groupGrid.querySelector(`[data-grid-position="${position}"]`)) continue;
      const slot = document.createElement('div');
      slot.className = 'pad-slot-empty pad-drag-spare-slot';
      slot.dataset.gridGroup = groupName;
      slot.dataset.gridPosition = String(position);
      slot.style.gridColumn = String((position % columns) + 1);
      slot.style.gridRow = String(Math.floor(position / columns) + 1);
      slot.setAttribute('aria-hidden', 'true');
      groupGrid.append(slot);
    }
  };
  const cancelHold = () => {
    clearTimeout(holdTimer);
    holdTimer = 0;
    clearHoldState();
    holdState = null;
  };
  const beginHold = (pad, x, y, inputType, pointerId = null) => {
    if (!pad || pad.classList.contains('empty')) return;
    cancelHold();
    const sourceGroup = pad.dataset.gridGroup;
    const sourcePosition = Number(pad.dataset.gridPosition);
    holdState = {
      id: pad.dataset.padId, pad, startX: x, startY: y,
      inputType, pointerId, active: false, moved: false, invalidDrop: false,
      sourceGroup, sourcePosition, targetGroup: sourceGroup, targetPosition: sourcePosition
    };
    holdTimer = window.setTimeout(() => {
      if (!holdState) return;
      holdState.active = true;
      holdState.pad.classList.add('long-press-armed');
      addSpareDropSlots(sourceGroup);
      if (navigator.vibrate) navigator.vibrate(24);
      if (inputType === 'pointer' && pointerId != null) {
        try { holdState.pad.setPointerCapture(pointerId); } catch {}
      }
    }, LONG_PRESS_MS);
  };
  const updateHoldTarget = (x, y) => {
    if (!holdState?.active) return;
    const targetElement = document.elementFromPoint(x, y)?.closest('[data-grid-group][data-grid-position]');
    clearHoldVisuals();
    holdState.pad.classList.add('long-press-armed');
    if (!targetElement) {
      holdState.moved = false;
      holdState.invalidDrop = false;
      return;
    }
    const targetGroup = targetElement.dataset.gridGroup;
    const targetPosition = Number(targetElement.dataset.gridPosition);
    if (!Number.isInteger(targetPosition) || targetPosition < 0) return;
    if (targetGroup !== holdState.sourceGroup) {
      holdState.moved = false;
      holdState.invalidDrop = true;
      targetElement.classList.add('invalid-drop-target');
      return;
    }
    holdState.targetGroup = targetGroup;
    holdState.targetPosition = targetPosition;
    holdState.invalidDrop = false;
    holdState.moved = targetPosition !== holdState.sourcePosition;
    if (holdState.moved) targetElement.classList.add(targetElement.classList.contains('sound-pad') ? 'drop-target' : 'drop-slot-target');
  };
  const finishHold = async (x, y, cancelled = false) => {
    if (!holdState) return;
    clearTimeout(holdTimer);
    const finished = holdState;
    if (finished.active && !cancelled) {
      updateHoldTarget(x, y);
      suppressPadClick = true;
      clearTimeout(clickSuppressionTimer);
      clickSuppressionTimer = window.setTimeout(() => { suppressPadClick = false; }, 900);
      if (finished.invalidDrop) {
        toast('Non puoi spostare un tasto da BRANI a LIST o viceversa.', 'error');
      } else if (finished.moved) {
        const changed = await movePadToGridPosition(finished.id, finished.targetGroup, finished.targetPosition);
        if (changed) toast('Tasto spostato nella posizione scelta.', 'success');
      } else {
        toast('Trascina il tasto su una cella vuota o su un altro tasto per scambiarli.');
      }
    }
    clearHoldState();
    holdState = null;
    holdTimer = 0;
  };

  grid.addEventListener('keydown', (event) => {
    const pad = event.target.closest('[data-pad-id]');
    if (!pad || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (editMode) openButtonEditor(pad.dataset.padId); else startButton(pad.dataset.padId);
  });

  // Mouse/pen path. Touch is handled separately so a hold can cancel page scrolling
  // only after the user crosses the long-press threshold.
  grid.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || (event.button !== undefined && event.button !== 0)) return;
    const pad = event.target.closest('[data-pad-id]');
    if (!pad || event.target.closest('[data-pad-menu]')) return;
    beginHold(pad, event.clientX, event.clientY, 'pointer', event.pointerId);
  });
  grid.addEventListener('pointermove', (event) => {
    if (!holdState || holdState.inputType !== 'pointer') return;
    const dx = event.clientX - holdState.startX;
    const dy = event.clientY - holdState.startY;
    if (!holdState.active && Math.hypot(dx, dy) > MOVE_CANCEL_PX) return cancelHold();
    if (holdState.active) {
      event.preventDefault();
      updateHoldTarget(event.clientX, event.clientY);
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (holdState?.inputType === 'pointer') finishHold(event.clientX, event.clientY);
  });
  window.addEventListener('pointercancel', () => {
    if (holdState?.inputType === 'pointer') cancelHold();
  });

  // Android touch path: passive start, then prevent scroll only after long-press activation.
  grid.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return cancelHold();
    const pad = event.target.closest('[data-pad-id]');
    if (!pad || event.target.closest('[data-pad-menu]')) return;
    const touch = event.touches[0];
    beginHold(pad, touch.clientX, touch.clientY, 'touch');
  }, {passive: true});
  grid.addEventListener('touchmove', (event) => {
    if (!holdState || holdState.inputType !== 'touch' || !event.touches.length) return;
    const touch = event.touches[0];
    const dx = touch.clientX - holdState.startX;
    const dy = touch.clientY - holdState.startY;
    if (!holdState.active && Math.hypot(dx, dy) > MOVE_CANCEL_PX) return cancelHold();
    if (holdState.active) {
      event.preventDefault();
      updateHoldTarget(touch.clientX, touch.clientY);
    }
  }, {passive: false});
  window.addEventListener('touchend', (event) => {
    if (holdState?.inputType !== 'touch') return;
    const touch = event.changedTouches[0];
    finishHold(touch?.clientX ?? holdState.startX, touch?.clientY ?? holdState.startY);
  }, {passive: true});
  window.addEventListener('touchcancel', () => {
    if (holdState?.inputType === 'touch') cancelHold();
  }, {passive: true});

  // Mouse, pen and Android touch all use the same long-press-to-position gesture.

  $$('.filter-pill').forEach((button) => button.addEventListener('click', () => {
    activeTrackFilter = button.dataset.trackFilter; $$('.filter-pill').forEach((pill) => pill.classList.toggle('active', pill === button)); renderLibrary();
  }));
  window.addEventListener('online', renderStatus); window.addEventListener('offline', renderStatus);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && players.size) requestWakeLock(); });
  $('#backup-file-picker').addEventListener('change', (event) => { const file = event.target.files?.[0]; if (file) importBackup(file); event.target.value = ''; });
  $('#allsports-audio-folder-picker').addEventListener('change', (event) => { linkAllSportsAudioFiles(event.target.files); event.target.value = ''; });
  $('#allsports-download-file-picker').addEventListener('change', (event) => { linkAllSportsAudioFiles(event.target.files, 'Download'); event.target.value = ''; });
  $('#open-allsports-linker')?.addEventListener('click', openAllSportsAudioLinker);
}

async function switchPreset(direction) {
  const enabled = state.presets.filter((preset) => preset.enabled);
  if (enabled.length < 2) return;
  const index = enabled.findIndex((preset) => preset.id === state.activePresetId);
  const next = enabled[(index + direction + enabled.length) % enabled.length];
  state.activePresetId = next.id; await persist(); renderAll();
}

async function migrateCleanSoundboard() {
  let changed = false;
  state.presets ||= [];
  state.playlists ||= [];
  state.tracks ||= [];
  // L'utente ha scelto di eliminare Natale: se una vecchia copia è ancora
  // presente nel database, la rimuoviamo insieme al riferimento del relativo pad.
  const christmas = state.playlists.filter((playlist) => String(playlist.name || '').trim().toLowerCase() === 'natale');
  const christmasIds = new Set(christmas.map((playlist) => playlist.id));
  if (christmas.length) {
    state.playlists = state.playlists.filter((playlist) => !christmasIds.has(playlist.id));
    changed = true;
  }
  for (const preset of state.presets) {
    const before = (preset.buttons || []).length;
    preset.buttons = (preset.buttons || []).filter((button) => {
      const referencesDeletedChristmas = button.sourceType === 'playlist' && christmasIds.has(button.sourceId);
      const orphanedPlaylist = button.sourceType === 'playlist' && !state.playlists.some((playlist) => playlist.id === button.sourceId);
      const obsoleteNatalePad = String(button.label || '').trim().toLowerCase() === 'natale' && (referencesDeletedChristmas || !button.sourceId || orphanedPlaylist);
      return !referencesDeletedChristmas && !orphanedPlaylist && !obsoleteNatalePad;
    });
    if (preset.buttons.length !== before) changed = true;
  }
  if (changed) await persist();
}

async function migrateUnifiedMainPresetV14() {
  state.settings.migrations ||= {};
  if (state.settings.migrations.unifiedMainPresetV14) return;

  const normalizedName = (value) => String(value || '').trim().toLocaleLowerCase('it-IT');
  const volleyPreset = state.presets.find((preset) => normalizedName(preset.name) === 'volley');
  let mainPreset = state.presets.find((preset) => normalizedName(preset.name) === 'principale');
  if (!mainPreset) {
    mainPreset = state.presets.find((preset) => preset !== volleyPreset && normalizedName(preset.name) !== 'buon compleanno') || null;
  }
  if (!mainPreset) {
    const buttons = Array.from({length: STANDARD_BUTTONS}, (_, index) => defaultButton(index + 1));
    mainPreset = {id: uid('preset'), name: 'Principale', titleColor: '#f2f5f8', theme: '#182838', background: 'court', enabled: true, buttons};
    state.presets.unshift(mainPreset);
  }
  mainPreset.buttons ||= [];

  if (volleyPreset && volleyPreset.id !== mainPreset.id) {
    const configuredVolleyPads = (volleyPreset.buttons || []).filter((button) => button && button.sourceType && button.sourceId);
    const existingIds = new Set(state.presets.filter((preset) => preset.id !== volleyPreset.id).flatMap((preset) => (preset.buttons || []).map((button) => button.id)));
    let nextSlot = Math.max(0, ...mainPreset.buttons.map((button) => Number(button.slot) || 0)) + 1;
    for (const originalButton of configuredVolleyPads) {
      const button = {...originalButton, slot: nextSlot++};
      if (existingIds.has(button.id)) button.id = uid('pad');
      existingIds.add(button.id);
      mainPreset.buttons.push(button);
    }
    if (state.activePresetId === volleyPreset.id) state.activePresetId = mainPreset.id;
    state.presets = state.presets.filter((preset) => preset.id !== volleyPreset.id);
  }

  // Pre-create the empty birthday preset, with no standard or custom pads.
  let birthdayPreset = state.presets.find((preset) => normalizedName(preset.name) === 'buon compleanno');
  if (!birthdayPreset) {
    birthdayPreset = {
      id: uid('preset'), name: 'Buon Compleanno', titleColor: '#f2f5f8', theme: '#38243f',
      background: 'court', logoData: '', enabled: true, allowEmptyPads: true, buttons: []
    };
    state.presets.push(birthdayPreset);
  } else {
    birthdayPreset.allowEmptyPads = true;
    birthdayPreset.buttons ||= [];
  }

  // The main preset remains the default board; Birthday is available from the preset selector.
  if (!state.presets.some((preset) => preset.id === state.activePresetId) || state.activePresetId === birthdayPreset.id) {
    state.activePresetId = mainPreset.id;
  }
  state.settings.plugins ||= {};
  state.settings.plugins.meter = false;
  state.settings.plugins.gain = false;
  state.settings.migrations.unifiedMainPresetV14 = true;
  await persist();
  console.info(`CourtSide v1.4 migration complete: merged ${volleyPreset ? 'Volley preset' : 'no legacy Volley preset'}; Birthday preset ready.`);
}

async function initialize() {
  try {
    db = await openDatabase();
    state = await dbGet('meta', 'state') || freshState();
    if (!state.presets?.length) state = freshState();
    state.settings = {...freshState().settings, ...(state.settings || {})};
    state.settings.plugins = {...freshState().settings.plugins, ...(state.settings.plugins || {})};
    await migrateCleanSoundboard();
    await migrateUnifiedMainPresetV14();
    state.presets.forEach((preset) => {
      preset.buttons ||= [];
      if (!preset.allowEmptyPads) for (let i = preset.buttons.length; i < STANDARD_BUTTONS; i++) preset.buttons.push(defaultButton(i + 1));
      preset.buttons.forEach((button, index) => { button.slot ??= index + 1; button.enabled ??= true; button.borderColor ||= '#405a73'; button.size ||= 'normal'; });
    });
    if (!state.presets.some((preset) => preset.id === state.activePresetId)) state.activePresetId = state.presets[0].id;
    await persist();
  } catch (error) {
    console.error(error);
    document.body.innerHTML = `<div style="max-width:620px;margin:10vh auto;padding:24px;color:#eef3f8;font:14px system-ui;background:#182838;border:1px solid #40546a;border-radius:14px"><h2>Archivio locale non disponibile</h2><p>${escapeHtml(error.message)}</p><p>Apri CourtSide da Chrome aggiornato usando un indirizzo HTTPS oppure da localhost.</p></div>`;
    return;
  }
  $('#quick-notes').value = state.settings.notes || '';
  bindEvents(); renderAll();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').then(() => {}).catch((error) => console.warn('Service worker non registrato', error));
  }
  if (window.matchMedia('(display-mode: standalone)').matches) $('#install-button').classList.add('hidden');
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); deferredInstallPrompt = event; $('#install-button').classList.remove('hidden');
});
window.addEventListener('appinstalled', () => { $('#install-button').classList.add('hidden'); toast('CourtSide installata sul dispositivo.', 'success'); });

initialize();
