// PeatProbe - main controller.

import * as DB from './db.js';
import * as MapView from './map.js';
import * as Packs from './packs.js';
import * as Sync from './sync.js';
import { QUALITY, PACK, FIREBASE, BASEMAPS } from './config.js';
import { fmtBytes, fmtDistance } from './geo.js';
import { INFO_HTML } from './info.js';
import * as Chart from './chart.js';
import * as Grid from './grid.js';
import * as Review from './review.js';
import * as Form from './form.js';
import * as Sheet from './sheet.js';

// Ordered from least to most consumed; the value is what gets stored, the
// label is what the surveyor sees and what lands in the CSV.
// A measurement adopts the nearest sampling node when it is taken within
// this distance of it (half the 100 m spacing, with a little GPS slack).
const GRID_ATTACH_M = 60;


const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const state = {
  points: [],
  packs: new Map(),      // fireId -> pack
  gps: null,             // { lat, lon, accuracy, ts }
  draft: null,           // { lat, lon, accuracy, manual }
  photos: [],              // [{blob, url}] - first is required, rest optional
  listFilter: { text: '', downloadedOnly: false, near: null },
  photoUrls: new Map(),
  downloading: new Set(),
  dlProgress: new Map(),   // fireId -> { name, done, total } for the map pill
};

// Closing or reloading mid-download silently loses the pack - the browser
// kills the fetches and nothing is saved. Ask first.
window.addEventListener('beforeunload', (e) => {
  if (state.downloading.size) { e.preventDefault(); e.returnValue = ''; }
});

// ══════════════════════════════════════════════════════════ boot
async function boot() {
  $('#info-pane').innerHTML = INFO_HTML;
  wireTabs();
  wireForm();
  wireButtons();
  wireFireDetail();
  wireNetwork();

  await refreshPacks();

  try {
    await MapView.initMap({
      onFireSelect: handleFireSelect,
      onManualPlace: handleManualPlace,
      onFireDetails: openFireDetail,
      onIndexLoaded: () => renderFireList(),
    });
  } catch (err) {
    toast(err.message, 6000);
  }

  // After the map exists, so the points layer has somewhere to draw.
  await refreshPoints();
  MapView.setPackStates(packStateMap());
  startGps();
  updateStorageDisplay();
  updateSyncPill();

  // The service worker is cache-first, which is right in the field and
  // maddening in development - it serves yesterday's JavaScript and every
  // change looks like it did nothing. Skip it on localhost unless you are
  // deliberately testing offline behaviour (add ?sw=1 for that).
  const isLocal = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  const wantSW = !isLocal || new URLSearchParams(location.search).has('sw');
  if ('serviceWorker' in navigator && wantSW) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  } else if ('serviceWorker' in navigator) {
    // Clear one left behind by an earlier session, or the stale cache wins.
    navigator.serviceWorker.getRegistrations()
      .then(rs => rs.forEach(r => r.unregister())).catch(() => {});
  }

  // A device that has never persisted is a device that can silently lose a
  // day's fieldwork. Ask early, while the user is still on wifi.
  if (await DB.getMeta('askedPersist') !== true) {
    const ok = await DB.requestPersistence();
    await DB.setMeta('askedPersist', true);
    if (!ok) toast('Tip: add this app to your home screen so your data is not cleared.', 6000);
  }

  Form.render($('#survey-fields'));
  // A typed grid reference moves the tree to that spot.
  Form.onGridRefEntered((r) => {
    if (!state.draft) return;
    if (!r) {
      toast('That grid reference was not recognised, so the location was not moved. Use the form TQ 45182 30227.', 6000);
      return;
    }
    state.draft = { lat: r.lat, lon: r.lon, accuracy: null, manual: true, gridPrecision: r.precisionM };
    renderDraftLocation();
    toast('Location moved to the grid reference.', 3000);
  });


  // Landing back from a redirect sign-in: finish it, then sync whatever was
  // stuck waiting for exactly this.
  if (Sync.isEnabled() && navigator.onLine) {
    Sync.completeRedirect().then((u) => {
      if (u) {
        toast(`Signed in${u.email ? ' as ' + u.email : ''}. Syncing…`, 3500);
        renderAuthLine();
        doSync({ quiet: true });
      }
    }).catch(() => {});
  }

  // The Review tab exists only for admins - checked once the auth state is
  // known. The Firestore rules are the real gate; this is just the door.
  if (Sync.isEnabled() && navigator.onLine) {
    Sync.isAdminUser().then((ok) => { if (ok) $('#tab-review').hidden = false; })
      .catch(() => {});
    renderAuthLine();
  }

}

// ══════════════════════════════════════════════════════════ tabs
function wireTabs() {
  $$('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.tab').forEach(b => b.classList.toggle('is-active', b === btn));
      const v = btn.dataset.view;
      $$('.view').forEach(s => s.classList.toggle('is-active', s.id === `view-${v}`));
      if (v === 'map') setTimeout(() => MapView.getMap().invalidateSize(), 60);
      if (v === 'fires') { renderFireList(); updateStorageDisplay(); }
      if (v === 'data') renderPointList();
      if (v === 'review') openReviewQueue();
    });
  });
}

const showTab = (v) => $(`.tab[data-view="${v}"]`).click();

// ══════════════════════════════════════════════════════════ packs
async function refreshPacks() {
  const list = await DB.allPacks();
  state.packs = new Map(list.map(p => [p.fireId, p]));
}

function packStateMap() {
  const m = new Map();
  for (const [id, p] of state.packs) m.set(id, Packs.packState(p));
  return m;
}

async function handleFireSelect(feature) {
  const id = feature.properties.id;
  // Every early exit says why. A silent return after a tap is
  // indistinguishable from a broken button.
  if (state.downloading.has(id)) {
    toast('That pack is already downloading — progress is on the map.', 3500);
    return;
  }

  const existing = state.packs.get(id);
  if (existing && Packs.packState(existing) === 'ready') {
    toast('Pack already downloaded — this site works offline.', 3000);
    MapView.zoomToFire(feature);
    return;
  }

  const est = Packs.estimatePack(feature);
  if (est.tooBig) { toast(`Too large: ${est.count} tiles.`, 5000); return; }
  if (est.shouldWarn) {
    const ok = confirm(
      `${Packs.fireName(feature.properties)}\n\n` +
      `${est.count} map tiles, roughly ${fmtBytes(est.estBytes)}.\n\n` +
      `Download now? Best done on wifi.`
    );
    if (!ok) return;
  }

  await downloadFire(feature);
}

async function downloadFire(feature) {
  const id = feature.properties.id;
  const name = Packs.fireName(feature.properties);
  state.downloading.add(id);
  state.dlProgress.set(id, { name, done: 0, total: 1 });
  renderFireList();
  updateDlPill();

  const bar = document.querySelector(`[data-progress="${cssEscape(id)}"] > div`);
  try {
    const pack = await Packs.downloadPack(feature, ({ done, total }) => {
      const el = document.querySelector(`[data-progress="${cssEscape(id)}"] > div`) || bar;
      if (el) el.style.width = `${Math.round((done / total) * 100)}%`;
      state.dlProgress.set(id, { name, done, total });
      updateDlPill();
    });
    state.packs.set(id, pack);
    MapView.setPackStates(packStateMap());
    toast(
      pack.failed
        ? `${pack.name}: ${pack.failed} of ${pack.tileCount} tiles missing. Tap Update on this site to fetch just those.`
        : `${pack.name} ready for offline use (${fmtBytes(pack.bytes)}).`,
      6000
    );
    if (Sync.isEnabled() && navigator.onLine) {
      try { await Sync.pullForFires([id]); await refreshPoints(); } catch {}
    }
  } catch (err) {
    toast(err.name === 'AbortError' ? 'Download cancelled' : `Download failed: ${err.message}`, 5000);
  } finally {
    state.downloading.delete(id);
    state.dlProgress.delete(id);
    updateDlPill();
    await updateStorageDisplay();
    renderFireList();
  }
}

/** One pill covers all running downloads; hidden when there are none. */
function updateDlPill() {
  const pill = $('#dl-pill');
  const jobs = [...state.dlProgress.values()];
  if (!jobs.length) { pill.hidden = true; return; }
  pill.hidden = false;
  const done = jobs.reduce((a, j) => a + j.done, 0);
  const total = jobs.reduce((a, j) => a + j.total, 0) || 1;
  $('#dl-pill-fill').style.width = `${Math.round((done / total) * 100)}%`;
  $('#dl-pill-text').textContent = jobs.length === 1
    ? `Downloading ${jobs[0].name} · ${Math.round((done / total) * 100)}%`
    : `Downloading ${jobs.length} packs · ${Math.round((done / total) * 100)}%`;
}

async function deleteFirePack(fireId) {
  const local = state.points.filter(p => p.fireId === fireId && p.status === 'pending');
  if (local.length && !confirm(
    `${local.length} record(s) from this site have not been sent in yet.\n\n` +
    `Deleting the pack keeps your records, but you will lose the offline map. Continue?`
  )) return;

  await Packs.removePack(fireId);
  state.packs.delete(fireId);
  MapView.setPackStates(packStateMap());
  await updateStorageDisplay();
  renderFireList();
  toast('Pack deleted.');
}

// ══════════════════════════════════════════════════════════ fire list
function renderFireList() {
  const idx = MapView.getFireIndex();
  const ul = $('#fire-list');
  if (!idx) { ul.innerHTML = '<li class="muted">Loading sites…</li>'; return; }

  let items;
  if (state.listFilter.near && state.gps) {
    items = MapView.firesNear(state.gps.lat, state.gps.lon, 40);
  } else {
    items = idx.features.map(f => ({ f, d: null }));
  }

  const q = state.listFilter.text.trim().toLowerCase();
  if (q) {
    items = items.filter(({ f }) => {
      const p = f.properties;
      return `${Packs.fireName(p)} ${p.id} ${p.COUNTRY || ''}`.toLowerCase().includes(q);
    });
  }
  if (state.listFilter.downloadedOnly) items = items.filter(({ f }) => state.packs.has(f.properties.id));
  if (!state.listFilter.near && !q) items = items.slice(0, 60);

  if (!items.length) { ul.innerHTML = '<li class="muted">No sites match.</li>'; return; }

  ul.innerHTML = '';
  for (const { f, d } of items) {
    const p = f.properties;
    const pack = state.packs.get(p.id);
    const st = state.downloading.has(p.id) ? 'downloading' : Packs.packState(pack);
    const badge = {
      none: '<span class="badge badge--none">Not downloaded</span>',
      ready: '<span class="badge badge--ready">Offline ready</span>',
      stale: '<span class="badge badge--stale">Update available</span>',
      downloading: '<span class="badge badge--pending">Downloading…</span>',
    }[st];

    const li = document.createElement('li');
    li.className = 'fire-card';
    li.dataset.state = st === 'downloading' ? 'none' : st;
    li.innerHTML = `
      <div class="fire-card__top">
        <div>
          <p class="fire-card__name">${esc(Packs.fireName(p))}</p>
          <div class="fire-card__meta">${esc(Packs.fireSubtitle(p))}${d != null ? ` · ${fmtDistance(d)} away` : ''}</div>
          ${pack ? `<div class="fire-card__meta">${fmtBytes(pack.bytes)} · ${new Date(pack.downloadedAt).toLocaleDateString('en-GB')}</div>` : ''}
        </div>
        ${badge}
      </div>
      <div class="fire-card__actions"></div>
      ${st === 'downloading' ? `<div class="progress" data-progress="${esc(p.id)}"><div></div></div>` : ''}
    `;

    const actions = li.querySelector('.fire-card__actions');
    actions.append(mkBtn('Show on map', 'btn--sm', () => { showTab('map'); MapView.zoomToFire(f); }));
    if (st === 'none') actions.append(mkBtn('Download', 'btn--sm btn--primary', () => handleFireSelect(f)));
    if (st === 'stale') actions.append(mkBtn('Update', 'btn--sm btn--primary', () => downloadFire(f)));
    if (pack) actions.append(mkBtn('Delete pack', 'btn--sm', () => deleteFirePack(p.id)));
    ul.append(li);
  }
}

// ══════════════════════════════════════════════════════════ GPS
function startGps() {
  if (!navigator.geolocation) { toast('This device has no location support.'); return; }
  navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      state.gps = { lat: latitude, lon: longitude, accuracy, ts: pos.timestamp };
      MapView.showGps(latitude, longitude, accuracy);
      if ($('#point-dialog').open && state.draft && !state.draft.manual && !state.draft.locked) {
        state.draft = { lat: latitude, lon: longitude, accuracy, manual: false };
        renderDraftLocation();
      }
    },
    (err) => {
      if (err.code === err.PERMISSION_DENIED) {
        toast('Location permission denied. You can still place points by tapping the map.', 6000);
      }
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
  );
}

// ══════════════════════════════════════════════════════════ record form
function wireButtons() {
  $('#btn-add').addEventListener('click', openForm);
  $('#btn-locate').addEventListener('click', () => {
    if (state.gps) MapView.centreOnGps(state.gps.lat, state.gps.lon);
    else toast('Still waiting for a GPS fix…');
  });
  $('#fire-search').addEventListener('input', (e) => {
    state.listFilter.text = e.target.value; renderFireList();
  });
  $('#btn-near-me').addEventListener('click', (e) => {
    if (!state.gps) { toast('Waiting for a GPS fix…'); return; }
    state.listFilter.near = !state.listFilter.near;
    e.target.classList.toggle('is-on', state.listFilter.near);
    renderFireList();
  });
  $('#btn-show-downloaded').addEventListener('click', (e) => {
    state.listFilter.downloadedOnly = !state.listFilter.downloadedOnly;
    e.target.classList.toggle('is-on', state.listFilter.downloadedOnly);
    renderFireList();
  });
  $('#btn-export').addEventListener('click', exportCsv);
  $('#btn-sync').addEventListener('click', doSync);
  $('#sync-pill').addEventListener('click', () => showTab('data'));
  $('#btn-review-reload').addEventListener('click', openReviewQueue);
  $('#btn-backup').addEventListener('click', downloadBackup);
}

// ══════════════════════════════════════════════════════════ backup (admin)
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * Full-database export: every measurement, every status, as JSON (lossless,
 * for restoring) and CSV (for spreadsheets/R). Photos are not downloaded -
 * their Storage URLs are in both files.
 */
async function downloadBackup() {
  const st = $('#backup-status');
  try {
    st.textContent = 'Fetching…';
    const rows = await Sync.fetchAll((n) => { st.textContent = `Fetching… ${n}`; });
    if (!rows.length) { st.textContent = 'Database is empty.'; return; }
    const day = new Date().toISOString().slice(0, 10);
    saveBlob(new Blob([JSON.stringify(rows, null, 1)], { type: 'application/json' }),
             `ashdown-backup-${day}.json`);
    const qcols = Form.csvColumns();
    const cols = ['uuid', 'status', 'lat', 'lon', 'accuracyM', ...qcols, 'comment',
      'userEmail', 'createdAt', 'syncedAt', 'locationSource', 'photoUrls'];
    const cell = (r, c) => {
      let v = qcols.includes(c) ? (r.answers || {})[c] : r[c];
      if (Array.isArray(v)) v = v.join('; ');
      if ((c === 'createdAt' || c === 'syncedAt') && v) v = new Date(v).toISOString();
      return `"${String(v ?? '').replace(/"/g, '""')}"`;
    };
    const csv = [cols.join(',')]
      .concat(rows.map(r => cols.map(c => cell(r, c)).join(',')))
      .join('\r\n');
    saveBlob(new Blob(['﻿' + csv], { type: 'text/csv' }),
             `ashdown-backup-${day}.csv`);
    st.textContent = `Saved ${rows.length} record(s) as JSON + CSV.`;
  } catch (e) {
    st.textContent = `Backup failed: ${e.message || e}`;
  }
}

// ══════════════════════════════════════════════════════════ fire detail
async function openFireDetail(feature) {
  const dlg = $('#fire-dialog');
  const host = $('#fire-detail');
  state.detailFire = feature;
  const id = feature.properties.id;

  host.innerHTML = '<p class="muted">Loading…</p>';
  dlg.showModal();

  const stats = await Chart.statsFor(id);
  const pr = feature.properties;
  const ok = Chart.renderFireChart(host, stats, {
    name: Packs.fireName(pr),
    firedate: pr.FIREDATE,
    finaldate: pr.FINALDATE,
    id: pr.id,
  });
  if (!ok) {
    host.innerHTML =
      `<h3>${esc(Packs.fireName(feature.properties))}</h3>
       <p class="muted small">${esc(Packs.fireSubtitle(feature.properties))}</p>
       <p class="chart__empty">No burn severity for this fire. Severity was only
       computed for fires of 50 ha or more that had a usable cloud-free
       Sentinel-2 pair before and after the burn.</p>`;
  }

  const st = Packs.packState(state.packs.get(id));
  const dl = $('#fire-download');
  dl.textContent = { none: 'Download pack', ready: 'Pack downloaded', stale: 'Update pack' }[st];
  dl.disabled = st === 'ready';
}

function wireFireDetail() {
  $('#fire-close').addEventListener('click', () => $('#fire-dialog').close());
  $('#fire-zoom').addEventListener('click', () => {
    $('#fire-dialog').close();
    if (state.detailFire) { showTab('map'); MapView.zoomToFire(state.detailFire); }
  });
  $('#fire-download').addEventListener('click', () => {
    const f = state.detailFire;
    $('#fire-dialog').close();
    if (f) handleFireSelect(f);
  });
}

async function openForm() {
  if (state.editing) {
    // An edit was left open (closed with the ✕). Don't mix it with a new tree.
    if (!confirm('You were changing a saved tree and have not saved the changes. Discard them and start a new tree?')) {
      $('#point-dialog').showModal();
      return;
    }
    await resetForm();
    state.editing = null;
    state.formInProgress = false;
  }
  setFormMode();
  if (!state.gps) {
    toast('No GPS fix yet — tap the map to place the point manually.', 5000);
    beginManualPlacement();
    return;
  }
  state.draft = { ...state.gps, manual: false };
  await startOrResumeForm();
  renderDraftLocation();
  $('#point-dialog').showModal();
}

function beginManualPlacement() {
  showTab('map');
  // Start from where the tree is now, so it is easy to nudge.
  if (state.draft && $('#point-dialog').open === false && state.formInProgress) {
    MapView.flyTo(state.draft.lat, state.draft.lon, 17);
  }
  MapView.setPlacingMode(true);
  const hint = $('#map-hint');
  hint.textContent = 'Tap the map where you made the record';
  hint.hidden = false;
}

async function handleManualPlace(latlng) {
  MapView.setPlacingMode(false);
  $('#map-hint').hidden = true;
  state.draft = { lat: latlng.lat, lon: latlng.lng, accuracy: null, manual: true };
  await startOrResumeForm();
  // Placed on the map: the grid reference follows, even if one was typed.
  Form.setLocation($('#survey-fields'), state.draft.lat, state.draft.lon, { force: true });
  renderDraftLocation();
  $('#point-dialog').showModal();
}

function setFormMode() {
  $('#point-dialog .sheet__head h2').textContent = state.editing ? 'Edit tree' : 'New tree';
  $('#form-save').textContent = state.editing ? 'Save changes' : 'Save record';
}

/** Open a saved (not yet sent) tree in the form, to change answers or add photos. */
async function openEdit(uuid) {
  const p = await DB.getPoint(uuid);
  if (!p) return;
  if (p.status !== 'pending') {
    toast('This tree has already been sent in, so change it in the Google Sheet instead.', 5000);
    return;
  }
  if (state.formInProgress && state.editing === uuid) {   // carry on where they left off
    setFormMode();
    $('#point-dialog').showModal();
    return;
  }
  if (state.formInProgress &&
      !confirm('You have a tree form open that is not saved. Discard it and edit this tree instead?')) return;

  await resetForm();
  state.editing = uuid;
  state.formInProgress = true;
  state.draft = { lat: p.lat, lon: p.lon, accuracy: p.accuracyM, manual: !!p.manualPlacement, locked: true };
  Form.fill($('#survey-fields'), p.answers, p.lat, p.lon);
  $('#comment-input').value = p.comment || '';
  const n = p.photoCount ?? (p.hasPhoto ? 1 : 0);
  for (let k = 0; k < n; k++) {
    const blob = (await DB.getPhoto(`${uuid}:${k}`)) || (k === 0 ? await DB.getPhoto(uuid) : null);
    if (blob) state.photos.push({ blob, url: URL.createObjectURL(blob) });
  }
  renderPhotoPreviews();
  setFormMode();
  renderDraftLocation();
  $('#point-dialog').showModal();
  $('#point-dialog .sheet__body').scrollTop = 0;
}

// A tree form is long: closing it by accident (back swipe, the ✕) keeps the
// answers, and the next + Record carries on. Only Cancel or Save clears it.
async function startOrResumeForm() {
  if (state.formInProgress) return;
  await resetForm();
  state.formInProgress = true;
}

function renderDraftLocation() {
  const d = state.draft;
  if (!d) return;
  Form.setLocation($('#survey-fields'), d.lat, d.lon);
  $('#loc-coords').textContent = `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`;

  const acc = $('#loc-acc');
  if (d.gridPrecision) {
    acc.textContent = `Placed from the grid reference (accurate to about ${Math.max(5, d.gridPrecision)} m)`;
    acc.className = 'muted small';
  } else if (d.locked) {
    acc.textContent = 'Location as saved. Use the button below to move it.';
    acc.className = 'muted small';
  } else if (d.manual) {
    acc.textContent = 'Placed manually on the map';
    acc.className = 'muted small';
  } else if (d.accuracy != null) {
    const poor = d.accuracy > QUALITY.maxAccuracyM;
    acc.textContent = `GPS accuracy ±${Math.round(d.accuracy)} m` +
      (poor ? ' — poor. Wait a moment or move to open sky if you can.' : '');
    acc.className = poor ? 'small accuracy-warn' : 'muted small';
  }

  const hit = MapView.findFireNear(d.lat, d.lon, 100);
  const fire = hit && hit.feature;
  state.draft.fire = fire;
  $('#loc-fire').textContent = !fire
    ? 'Outside the mapped survey site. That is fine, it will still be saved.'
    : hit.distM === 0
      ? `Inside: ${Packs.fireName(fire.properties)}`
      : `${Math.round(hit.distM)} m outside ${Packs.fireName(fire.properties)} — still counted as that site.`;

  // Nearest sampling node, so the surveyor sees which grid point this
  // measurement will belong to before saving.
  const gridEl = $('#loc-grid');
  gridEl.textContent = '';
  state.draft.grid = null;
  if (fire) {
    const seq = (state.draftSeq = (state.draftSeq || 0) + 1);
    Grid.nearestNode(fire.properties.id, d.lat, d.lon).then((node) => {
      if (seq !== state.draftSeq || !node) return;   // a newer GPS fix won
      state.draft.grid = node;
      gridEl.textContent = node.distM <= GRID_ATTACH_M
        ? `Grid point ${node.id} · ${Math.round(node.distM)} m away`
        : `Nearest grid point ${node.id} is ${Math.round(node.distM)} m away — too far to attach.`;
    }).catch(() => {});
  }
}

function wireForm() {
  const dlg = $('#point-dialog');
  $('#form-close').addEventListener('click', () => {
    dlg.close();
    toast(state.editing
      ? 'Your changes are not saved yet. Tap Edit on the tree to carry on.'
      : 'Your answers are kept. Tap + Record to carry on.', 4500);
  });
  $('#form-cancel').addEventListener('click', async () => {
    const msg = state.editing
      ? 'Discard your changes? The tree stays as it was last saved.'
      : 'Discard this tree? All the answers on this form will be cleared.';
    if (!confirm(msg)) return;
    await resetForm();
    state.formInProgress = false;
    state.editing = null;
    dlg.close();
  });
  $('#form-save').addEventListener('click', savePoint);
  $('#btn-pick-on-map').addEventListener('click', () => { dlg.close(); beginManualPlacement(); });



  // Each selection APPENDS. Photos are optional; add as many as you like.
  $('#photo-input').addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';                    // so picking the same photo again still works
    let failed = 0;
    for (const file of files) {
      try {
        const blob = await resizePhoto(file);
        state.photos.push({ blob, url: URL.createObjectURL(blob) });
      } catch {
        failed++;
      }
    }
    renderPhotoPreviews();
    if (failed) toast(`Could not read ${failed} of those pictures. Try choosing them again.`, 5000);
  });
}

async function resetForm() {
  const remembered = (await DB.getMeta('remembered')) || {};
  // Older versions remembered only the surveyor's name.
  if (!remembered.recorders) {
    const legacy = await DB.getMeta('surveyor');
    if (legacy) remembered.recorders = legacy;
  }
  Form.reset($('#survey-fields'), remembered);
  $('#comment-input').value = '';
  $('#form-error').hidden = true;
  for (const p of state.photos) URL.revokeObjectURL(p.url);
  state.photos = [];
  $('#photo-input').value = '';
  renderPhotoPreviews();
}

function renderPhotoPreviews() {
  const host = $('#photo-previews');
  host.innerHTML = '';
  state.photos.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'ph';
    d.innerHTML = `<img src="${p.url}" alt="Photo ${i + 1}"><button type="button" aria-label="Remove photo ${i + 1}">✕</button>`;
    d.querySelector('button').addEventListener('click', () => {
      URL.revokeObjectURL(p.url);
      state.photos.splice(i, 1);
      renderPhotoPreviews();
    });
    host.appendChild(d);
  });
  $('#photo-hint').textContent = state.photos.length
    ? `${state.photos.length} photo(s) added. Tap Add photos to add another.`
    : 'Take a photo, or choose one from your photo library. You can add several.';
}

async function resizePhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, QUALITY.photoMaxEdgePx / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  return new Promise((res, rej) =>
    canvas.toBlob(b => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', QUALITY.photoQuality)
  );
}

async function savePoint() {
  const err = $('#form-error');
  err.hidden = true; // never leave a stale message from a previous attempt
  const host = $('#survey-fields');
  const answers = Form.read(host);
  const problem = Form.validate(answers);
  if (problem) {
    // Jump to the question itself; the message pops up where it can be seen.
    Form.highlight(host, problem.key);
    toast(problem.message, 4000);
    return;
  }
  if (!state.draft) return showErr(err, 'No location set.');
  // Mirror the server rules' UK bounding box here, so a mis-tapped test point
  // fails NOW with a real explanation instead of a cryptic permission error
  // at sync time.
  if (!(state.draft.lat > 49 && state.draft.lat < 61 &&
        state.draft.lon > -9 && state.draft.lon < 2.5)) {
    return showErr(err, 'This location is outside the UK, and the database only accepts UK points. Place the point inside the UK.');
  }

  const editingId = state.editing;
  const old = editingId ? await DB.getPoint(editingId) : null;
  const uuid = old ? old.uuid : crypto.randomUUID();
  const surveyor = answers.recorders || '';
  const fire = state.draft.fire;

  const point = {
    uuid,
    fireId: fire ? fire.properties.id : null,
    fireName: fire ? Packs.fireName(fire.properties) : null,
    lat: state.draft.lat,
    lon: state.draft.lon,
    accuracyM: state.draft.accuracy,
    manualPlacement: !!state.draft.manual,
    answers,
    gridId: (state.draft.grid && state.draft.grid.distM <= GRID_ATTACH_M) ? state.draft.grid.id : null,
    gridDistM: (state.draft.grid && state.draft.grid.distM <= GRID_ATTACH_M)
      ? Math.round(state.draft.grid.distM) : null,
    comment: $('#comment-input').value.trim(),
    surveyor,
    hasPhoto: state.photos.length > 0,
    photoCount: state.photos.length,
    photoUrl: null,
    status: 'pending',
    createdAt: old ? old.createdAt : Date.now(),
    ...(old ? { updatedAt: Date.now() } : {}),
  };

  if (old) {
    // Replace the photo set: the form holds every photo the tree should keep.
    const oldN = old.photoCount ?? (old.hasPhoto ? 1 : 0);
    for (let k = 0; k < oldN; k++) await DB.deletePhoto(`${uuid}:${k}`).catch(() => {});
    await DB.deletePhoto(uuid).catch(() => {});
  }
  for (let i = 0; i < state.photos.length; i++) {
    await DB.putPhoto(`${uuid}:${i}`, state.photos[i].blob);
  }
  await DB.putPoint(point);
  await DB.setMeta('remembered', Form.rememberable(answers));
  state.formInProgress = false;
  state.editing = null;

  $('#point-dialog').close();
  await refreshPoints();
  updateSyncPill();
  toast(editingId
    ? 'Changes saved.'
    : 'Tree saved on this phone. Send it in from My data when you are ready.', 4500);
}

const showErr = (el, msg) => { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'nearest' }); };

// ══════════════════════════════════════════════════════════ points
async function refreshPoints() {
  state.points = await DB.allPoints();
  state.points.sort((a, b) => b.createdAt - a.createdAt);

  for (const url of state.photoUrls.values()) URL.revokeObjectURL(url);
  state.photoUrls.clear();
  for (const p of state.points) {
    if (p.remote && p.photoUrl) { state.photoUrls.set(p.uuid, p.photoUrl); continue; }
    const blob = (p.photoCount != null ? await DB.getPhoto(`${p.uuid}:0`) : null)
              || await DB.getPhoto(p.uuid);
    if (blob) state.photoUrls.set(p.uuid, URL.createObjectURL(blob));
  }
  MapView.renderPoints(state.points, state.photoUrls);
  renderPointList();
}

function renderCampaigns() {
  const block = $('#campaign-block');
  // One survey site, so a per-site summary adds nothing. Delete this line to bring it back.
  block.hidden = true; return;
  const ul = $('#campaign-list');
  const groups = new Map();
  for (const p of state.points) {
    let fireId = p.fireId, fireName = p.fireName;
    if (!fireId) {
      // Older points saved without the buffer: re-attach for display only.
      const near = MapView.findFireNear(p.lat, p.lon, 100);
      if (near) { fireId = near.feature.properties.id; fireName = Packs.fireName(near.feature.properties); }
    }
    const key = fireId || 'unassigned';
    let g = groups.get(key);
    if (!g) groups.set(key, g = { fireId, name: fireName || 'Outside mapped fires',
      n: 0, latest: 0, earliest: Infinity, who: new Set(), lat: p.lat, lon: p.lon });
    g.n++; g.latest = Math.max(g.latest, p.createdAt || 0);
    g.earliest = Math.min(g.earliest, p.createdAt || Infinity);
    g.who.add(p.surveyor || p.userId || '?');
  }
  const rows = [...groups.values()].sort((a, b) => b.latest - a.latest).slice(0, 10);
  if (!rows.length) { block.hidden = true; return; }
  block.hidden = false;
  ul.innerHTML = '';
  const d = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  for (const g of rows) {
    const li = document.createElement('li');
    li.className = 'fire-card';
    const span = d(g.earliest) === d(g.latest) ? d(g.latest) : `${d(g.earliest)} – ${d(g.latest)}`;
    li.innerHTML = `<div class="fire-card__top"><div>
        <p class="fire-card__name">${esc(g.name)}</p>
        <div class="fire-card__meta">${g.n} point(s) · ${span} · ${g.who.size} surveyor(s)</div>
      </div><span class="badge badge--ready">Sampled</span></div>`;
    li.style.cursor = 'pointer';
    li.addEventListener('click', () => {
      showTab('map');
      const idx = MapView.getFireIndex();
      const f = g.fireId && idx && idx.features.find(x => x.properties.id === g.fireId);
      if (f) MapView.zoomToFire(f); else MapView.flyTo(g.lat, g.lon, 14);
    });
    ul.appendChild(li);
  }
}

function renderPointList() {
  renderCampaigns();
  const ul = $('#point-list');
  if (!state.points.length) {
    ul.innerHTML = '<li class="muted">No records yet. Open the map and tap <strong>+ Record</strong>.</li>';
    return;
  }
  ul.innerHTML = '';
  for (const p of state.points) {
    const li = document.createElement('li');
    li.className = 'point-card';
    const img = state.photoUrls.get(p.uuid);
    li.innerHTML = `
      ${img ? `<img src="${img}" alt="">` : '<div style="width:56px;height:56px;border-radius:8px;background:var(--line)"></div>'}
      <div class="point-card__main">
        <div class="point-card__depth">${esc(Form.summary(p.answers).title)}</div>
        <div class="muted small">${esc(Form.summary(p.answers).line)}</div>
        <div class="muted small">${new Date(p.createdAt).toLocaleDateString('en-GB')}${p.accuracyM != null ? ` · ±${Math.round(p.accuracyM)} m` : ''}</div>
        ${p.gridId ? `<div class="muted small">Grid ${esc(p.gridId)}</div>` : ''}
        ${(p.photoCount || 0) > 1 ? `<div class="muted small">${p.photoCount} photos</div>` : ''}
        <div class="point-card__actions">
          <span class="badge badge--${p.status === 'pending' ? 'pending' : 'ready'}">${p.status === 'pending' ? 'Not sent' : 'Sent'}</span>
          ${p.status === 'pending' ? '<button class="btn btn--sm" data-edit>✏️ Edit</button><button class="icon-btn" data-del aria-label="Delete this unsent record">🗑</button>' : ''}
        </div>
      </div>
    `;
    const del = li.querySelector('[data-del]');
    if (del) del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this unsent record and its photos? This cannot be undone.')) return;
      for (let k = 0; k < (p.photoCount || 1); k++) await DB.deletePhoto(`${p.uuid}:${k}`).catch(() => {});
      await DB.deletePhoto(p.uuid).catch(() => {});
      await DB.deletePoint(p.uuid);
      if (state.editing === p.uuid) { await resetForm(); state.editing = null; state.formInProgress = false; }
      await refreshPoints(); updateSyncPill();
      toast('Deleted.');
    });
    // Unsent trees open for editing; sent ones show where they are.
    li.addEventListener('click', () => {
      if (p.status === 'pending') openEdit(p.uuid);
      else { showTab('map'); MapView.flyTo(p.lat, p.lon, 17); }
    });
    ul.append(li);
  }
}

/** "Signed in as …" + sign-out, so a borrowed phone can switch accounts. */
async function renderAuthLine() {
  const el = $('#auth-line');
  if (!Sync.isEnabled()) { el.hidden = true; return; }
  let user = null;
  try { user = await Sync.currentUser(); } catch {}
  if (!user) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `Signed in as <strong>${esc(user.email || user.uid)}</strong> ·
    <button type="button" id="btn-signout" class="btn btn--sm" style="min-height:30px">Sign out</button>`;
  $('#btn-signout').addEventListener('click', async () => {
    try {
      await Sync.signOut();
      $('#tab-review').hidden = true;
      renderAuthLine();
      toast('Signed out. The next Sync now will ask who is signing in.', 4500);
    } catch (e) { toast(`Sign-out failed: ${e.message}`, 4000); }
  });
}

// ══════════════════════════════════════════════════════════ review (admin)
async function openReviewQueue() {
  const host = $('#review-list');
  try {
    await Review.open(host, {
      onShowOnMap: (r) => { showTab('map'); MapView.flyTo(r.lat, r.lon, 16); },
      onDecided: (r, status) => toast(status === 'verified' ? 'Approved.' : 'Rejected.', 1500),
      onRelocate: async (r, c) => {
        // The fire and grid node were derived from the WRONG position, so
        // re-derive both at the corrected one before writing.
        const hit = MapView.findFireNear(c.lat, c.lon, 100);
        const fire = hit && hit.feature;
        const fields = {
          lat: c.lat, lon: c.lon,
          fireId: fire ? fire.properties.id : null,
          fireName: fire ? Packs.fireName(fire.properties) : null,
          gridId: null, gridDistM: null,
        };
        if (fire) {
          const node = await Grid.nearestNode(fire.properties.id, c.lat, c.lon)
            .catch(() => null);
          if (node && node.distM <= GRID_ATTACH_M) {
            fields.gridId = node.id;
            fields.gridDistM = Math.round(node.distM);
          }
        }
        await Sync.setLocation(r.uuid, fields);
        const local = await DB.getPoint(r.uuid);
        if (local) { Object.assign(local, fields); await DB.putPoint(local); await refreshPoints(); }
        toast(`Moved to ${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}` +
              (fields.gridId ? ` · grid ${fields.gridId}` : ''), 3500);
      },
    });
  } catch (e) {
    // Diagnostic-rich failure: say WHO the request ran as, so a rules problem
    // and a session problem stop looking identical.
    let who = 'unknown';
    try { const u = await Sync.currentUser(); who = u ? (u.email || u.uid) : 'not signed in'; }
    catch {}
    host.innerHTML = `<p class="form-error">Could not load the queue: ${esc(e.message)}
      <br><span class="small">Signed in as: ${esc(who)} · ${esc(e.code || '')}</span></p>
      <p class="muted small">If you are signed in and this persists, the deployed
      Firestore rules likely differ from the repo copy — re-paste
      firestore.rules in the console (Regeln → Veröffentlichen) and retry.</p>`;
  }
}

// ══════════════════════════════════════════════════════════ sync + export
function updateSyncPill() {
  const n = state.points.filter(p => p.status === 'pending').length;
  const pill = $('#sync-pill');
  pill.hidden = n === 0;
  pill.textContent = `${n} not sent`;
  const note = $('#sync-note');
  if (!Sheet.isEnabled()) {
    note.innerHTML = n
      ? `<strong>${n} record(s) held on this phone.</strong> Sending is not set up yet, so use Export CSV to get them out.`
      : 'Sending is not set up yet. Records stay on this phone. Use Export CSV to get them out.';
  } else {
    note.textContent = n
      ? `${n} tree(s) saved on this phone and not sent yet. Tap a tree to check or change it, then tap Send in now (you need signal).`
      : 'Everything has been sent in.';
  }
}

let syncing = false;
async function doSync(opts = {}) {
  if (!Sheet.isEnabled()) {
    if (!opts.quiet) toast('Sending is not set up yet. Use Export CSV instead.', 5000);
    return;
  }
  if (!navigator.onLine) { if (!opts.quiet) toast('No signal. Your records are safe on this phone. They will go later.', 4500); return; }
  if (syncing) return;   // one send at a time, or a tree could go twice
  const waiting = state.points.filter(p => p.status === 'pending').length;
  if (!waiting) { toast('Nothing waiting to be sent.'); return; }
  if (!confirm(`Send ${waiting} tree(s) to the Google Sheet?\n\nAfter sending, they can no longer be changed in the app. Check them first if you need to add anything.`)) return;
  syncing = true;

  const btn = $('#btn-sync');
  btn.disabled = true;
  const original = btn.textContent;
  try {
    btn.textContent = 'Sending…';
    const { pushed, failed, firstError } = await Sheet.pushPending(({ done, total }) => {
      btn.textContent = `Sending ${Math.min(done + 1, total)} of ${total}…`;
    });
    await refreshPoints();
    updateSyncPill();
    if (!opts.quiet || pushed || failed) {
      toast(failed
        ? `Sent ${pushed}. ${failed} could not be sent (${firstError || 'unknown problem'}). They are safe and will be tried again.`
        : pushed ? `Sent ${pushed} record(s) to the Google Sheet.` : 'Nothing waiting to be sent.',
        failed ? 9000 : 3200);
    }
  } catch (e) {
    if (!opts.quiet) toast(`Could not send: ${e.message}`, 5000);
  } finally {
    syncing = false;
    btn.disabled = false;
    btn.textContent = original;
  }
}

function exportCsv() {
  if (!state.points.length) { toast('Nothing to export yet.'); return; }
  // The same columns, in the same order, as the Google Sheet.
  const cols = [...Sheet.recordColumns(), 'status'];
  const q = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = state.points.map(p => [...Sheet.recordValues(p), p.status === 'pending' ? 'not sent' : 'sent']
    .map(q).join(','));

  const blob = new Blob(['\uFEFF' + cols.join(',') + '\n' + rows.join('\n')],
    { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ashdown-trees-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('CSV exported. Photos are not included.', 5000);
}

// ══════════════════════════════════════════════════════════ misc
function wireNetwork() {
  const pill = $('#net-pill');
  const set = () => {
    const on = navigator.onLine;
    pill.dataset.state = on ? 'online' : 'offline';
    pill.textContent = on ? 'online' : 'offline';
  };
  window.addEventListener('online', set);
  window.addEventListener('offline', set);
  set();
}

async function updateStorageDisplay() {
  const info = await DB.storageInfo();
  const packs = [...state.packs.values()];
  const packBytes = packs.reduce((a, p) => a + (p.bytes || 0), 0);
  if (!info) {
    $('#storage-text').textContent = `${packs.length} pack(s), ${fmtBytes(packBytes)}.`;
    return;
  }
  const pct = info.quota ? Math.min(100, (info.usage / info.quota) * 100) : 0;
  $('#storage-fill').style.width = `${pct}%`;
  $('#storage-text').innerHTML =
    `${packs.length} pack(s) · ${fmtBytes(info.usage)} used of ${fmtBytes(info.quota)} available` +
    (info.persisted
      ? ' · <span style="color:var(--ok)">storage protected</span>'
      : ' · <span style="color:var(--ember)">not protected — add to home screen</span>');
}

let toastTimer;
function toast(msg, ms = 3200) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cssEscape = (s) => String(s).replace(/["\\]/g, '\\$&');

function mkBtn(label, cls, onClick) {
  const b = document.createElement('button');
  b.className = `btn ${cls}`;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

boot();
