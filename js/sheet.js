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

async function sendOne(p) {
  const payload = {
    key: SHEET.key,
    uuid: p.uuid,
    columns: recordColumns(),
    values: recordValues(p),
    photos: await photosOf(p),
  };
  // Sent as plain text on purpose: Google's script server only accepts
  // "simple" cross-site requests, and a JSON content type would be refused.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  let res;
  try {
    res = await fetch(SHEET.url, { method: 'POST', body: JSON.stringify(payload), signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`Google Sheet replied ${res.status}`);
  let reply;
  try { reply = await res.json(); } catch { throw new Error('Unexpected reply from the Google Sheet'); }
  if (!reply.ok) throw new Error(reply.error || 'The Google Sheet refused this record');
  return reply;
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
