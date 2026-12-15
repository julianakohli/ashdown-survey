// Sending records to a Google Sheet.
//
// Each saved tree is POSTed to a small Google Apps Script attached to your
// Google Sheet (the script is in tools/google-sheet-receiver.gs). The script
// adds one row per tree and saves photos to a Google Drive folder.
//
// No sign-in for volunteers. A record is marked "Sent" only after the Sheet
// confirms it, so nothing is lost on a dropped connection, and the script
// ignores a tree it already has, so a retry never makes a duplicate row.

import * as DB from './db.js';
import { SHEET } from './config.js';
import * as Form from './form.js';

export const isEnabled = () => !!(SHEET && SHEET.url && /^https:\/\//.test(SHEET.url));

/** Spreadsheet columns: fixed ones, every form question, then notes and photos. */
export function recordColumns() {
  return ['uuid', 'created_iso', 'lat', 'lon', 'gps_accuracy_m', 'manual_placement',
    ...Form.csvColumns(), 'comment', 'photo_count'];
}

export function recordValues(p) {
  return [
    p.uuid, new Date(p.createdAt).toISOString(),
    Number(p.lat.toFixed(6)), Number(p.lon.toFixed(6)),
    p.accuracyM != null ? Math.round(p.accuracyM) : '',
    p.manualPlacement ? 'yes' : 'no',
    ...Form.csvValues(p.answers),
    p.comment || '', p.photoCount ?? (p.hasPhoto ? 1 : 0),
  ];
}

function toBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

async function photosOf(p) {
  const out = [];
  const n = p.photoCount ?? (p.hasPhoto ? 1 : 0);
  for (let k = 0; k < n; k++) {
    const blob = (await DB.getPhoto(`${p.uuid}:${k}`)) || (k === 0 ? await DB.getPhoto(p.uuid) : null);
    if (blob) out.push(await toBase64(blob));
  }
  return out;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Add ?iphonetest to the app address to force the iPhone-friendly way (testing only).
const FORCE_FALLBACK = typeof location !== 'undefined' && /[?&]iphonetest\b/.test(location.search);

/**
 * Read a Google script answer by loading it as a <script>. Unlike fetch(),
 * this is never blocked by iPhone/Safari's cross-site checks.
 */
function jsonp(url, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const cb = `__sheetReply_${Math.random().toString(36).slice(2)}`;
    const s = document.createElement('script');
    const done = (val, err) => {
      clearTimeout(timer);
      delete window[cb];
      s.remove();
      err ? reject(err) : resolve(val);
    };
    const timer = setTimeout(() => done(null, new Error('No answer from the Google Sheet')), timeoutMs);
    window[cb] = (data) => done(data);
    s.onerror = () => done(null, new Error('Could not reach the Google Sheet'));
    s.src = `${url}${url.includes('?') ? '&' : '?'}callback=${cb}`;
    document.head.appendChild(s);
  });
}

async function sendOne(p) {
  const body = JSON.stringify({
    key: SHEET.key,
    uuid: p.uuid,
    columns: recordColumns(),
    values: recordValues(p),
    photos: await photosOf(p),
  });

  // 1. The normal way: send, and read the Sheet's answer directly.
  //    Sent as plain text on purpose: Google's script server only accepts
  //    "simple" cross-site requests, and a JSON content type would be refused.
  if (!FORCE_FALLBACK) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      const res = await fetch(SHEET.url, { method: 'POST', body, signal: ctrl.signal });
      if (!res.ok) throw new Error(`Google Sheet replied ${res.status}`);
      let reply;
      try { reply = await res.json(); } catch { throw new Error('Unexpected reply from the Google Sheet'); }
      if (!reply.ok) throw new Error(reply.error || 'The Google Sheet refused this record');
      return reply;
    } catch (err) {
      // A TypeError ("Load failed" on iPhone) means the answer could not be
      // read, not that the Sheet said no. Fall through to the second way.
      if (!(err instanceof TypeError)) throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. The iPhone-friendly way: send without reading the answer, then ask the
  //    Sheet whether this tree has arrived. Only a "yes" marks it as sent.
  //    Sending twice is harmless: the Sheet ignores a tree it already has.
  await fetch(SHEET.url, { method: 'POST', body, mode: 'no-cors' });
  const q = `${SHEET.url}?check=${encodeURIComponent(p.uuid)}&key=${encodeURIComponent(SHEET.key)}`;
  for (const wait of [1500, 3000, 6000, 10000]) {
    await sleep(wait);
    try {
      const r = await jsonp(q);
      if (r && r.ok && r.received) return { ok: true, photoUrls: r.photoUrls || [] };
      if (r && r.ok === false) throw new Error(r.error || 'The Google Sheet refused this record');
    } catch (err) {
      if (/refused|Wrong key/.test(err.message)) throw err;
      // otherwise: not confirmed yet, ask again
    }
  }
  throw new Error('Sent, but the Sheet has not confirmed it yet. It will be checked again later.');
}

/** Send every unsent record. Returns counts for the message shown afterwards. */
export async function pushPending(onProgress) {
  const pending = await DB.pendingPoints();
  let pushed = 0, failed = 0, firstError = null;
  for (let i = 0; i < pending.length; i++) {
    const p = pending[i];
    onProgress && onProgress({ done: i, total: pending.length });
    try {
      const reply = await sendOne(p);
      p.status = 'synced';
      p.photoUrls = reply.photoUrls || [];
      p.photoPending = false;
      p.syncedAt = Date.now();
      await DB.putPoint(p);
      pushed++;
    } catch (err) {
      console.warn('send failed for', p.uuid, err);
      if (!firstError) firstError = String(err.message || err).slice(0, 140);
      failed++;
    }
  }
  onProgress && onProgress({ done: pending.length, total: pending.length });
  return { pushed, failed, firstError };
}
