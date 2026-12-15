/**
 * ASHDOWN TREE SURVEY: GOOGLE SHEET RECEIVER
 *
 * This small script lives inside your Google Sheet. The app sends each tree
 * here; the script adds it as a new row and saves its photos to a Google
 * Drive folder called "Ashdown tree survey photos".
 *
 * ONE-OFF SETUP (about 10 minutes)
 *  1. Make a new Google Sheet (sheets.new). Give it a name, e.g. "Ashdown trees".
 *  2. In the Sheet: Extensions > Apps Script.
 *  3. Delete everything in the editor, paste in ALL of this file, click Save (💾).
 *  4. Click Deploy > New deployment. Click the ⚙ next to "Select type" and
 *     choose "Web app". Set:
 *       Execute as:      Me
 *       Who has access:  Anyone
 *     Click Deploy.
 *  5. Google asks you to authorise. Choose your account. If you see "Google
 *     hasn't verified this app", click Advanced > Go to ... (unsafe). This is
 *     normal for your own script: it is asking for permission to write to
 *     YOUR sheet and YOUR Drive, nobody else's. Click Allow.
 *  6. Copy the "Web app URL" (it ends in /exec) and send it to Claude, or
 *     paste it into js/config.js as SHEET.url.
 *
 * Changed this script later? Deploy > Manage deployments > ✏ (edit) >
 * Version: New version > Deploy. The web app URL stays the same.
 */

// Must match SHEET.key in js/config.js.
const KEY = 'er7kVx2yFpFKRueDQH9slyqN';
const SHEET_NAME = 'Trees';
const PHOTO_FOLDER = 'Ashdown tree survey photos';

function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'Could not read the record' });
  }
  if (data.key !== KEY) return reply({ ok: false, error: 'Wrong key' });
  if (!/^[0-9a-f-]{36}$/i.test(String(data.uuid))) return reply({ ok: false, error: 'Bad record id' });
  if (!Array.isArray(data.columns) || !Array.isArray(data.values) ||
      data.columns.length !== data.values.length || data.columns.length > 300) {
    return reply({ ok: false, error: 'Badly formed record' });
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);   // one tree at a time, so two phones never clash
    const sheet = getSheet();
    const header = ensureHeader(sheet, data.columns.concat(['photo_links', 'received_at']));

    // Already have this tree? (A phone retrying after a dropped connection.)
    const existing = findRow(sheet, header, data.uuid);
    if (existing) {
      const links = String(existing[header.indexOf('photo_links')] || '');
      return reply({ ok: true, duplicate: true, photoUrls: links ? links.split(' ') : [] });
    }

    const links = savePhotos(data.uuid, data.photos || []);
    const row = header.map(function (h) {
      if (h === 'photo_links') return links.join(' ');
      if (h === 'received_at') return new Date();
      const i = data.columns.indexOf(h);
      return i === -1 ? '' : clean(data.values[i]);
    });
    sheet.appendRow(row);
    return reply({ ok: true, photoUrls: links });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// Visiting the web app URL in a browser shows a "running" message, so you can
// check it is live. The app also asks here "did tree X arrive?": iPhones
// cannot always read the answer to a send, so they check this way instead.
function doGet(e) {
  const p = (e && e.parameter) || {};
  let out = { ok: true, message: 'The Ashdown tree survey receiver is running.' };
  if (p.check) {
    if (p.key !== KEY) {
      out = { ok: false, error: 'Wrong key' };
    } else {
      const sheet = getSheet();
      const width = sheet.getLastColumn();
      const header = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(String) : [];
      const row = findRow(sheet, header, String(p.check));
      const links = row ? String(row[header.indexOf('photo_links')] || '') : '';
      out = { ok: true, received: !!row, photoUrls: links ? links.split(' ') : [] };
    }
  }
  // Answer as a script when asked to (the iPhone-friendly way of reading it).
  if (p.callback && /^[A-Za-z_$][0-9A-Za-z_$]{0,60}$/.test(p.callback)) {
    return ContentService.createTextOutput(p.callback + '(' + JSON.stringify(out) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return reply(out);
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
}

// Header row = the app's question keys. If the form gains a question later,
// its column is added on the right; existing columns are never moved.
function ensureHeader(sheet, wanted) {
  const width = sheet.getLastColumn();
  let header = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(String) : [];
  const missing = wanted.filter(function (c) { return header.indexOf(c) === -1; });
  if (missing.length) {
    sheet.getRange(1, header.length + 1, 1, missing.length).setValues([missing]);
    header = header.concat(missing);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, header.length).setFontWeight('bold');
  }
  return header;
}

function findRow(sheet, header, uuid) {
  const last = sheet.getLastRow();
  const col = header.indexOf('uuid') + 1;
  if (last < 2 || col < 1) return null;
  const hit = sheet.getRange(2, col, last - 1, 1).createTextFinder(uuid).matchEntireCell(true).findNext();
  if (!hit) return null;
  return sheet.getRange(hit.getRow(), 1, 1, header.length).getValues()[0];
}

function savePhotos(uuid, photos) {
  if (!photos.length) return [];
  const folder = getFolder();
  return photos.slice(0, 20).map(function (b64, i) {
    const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', uuid + '-' + (i + 1) + '.jpg');
    return folder.createFile(blob).getUrl();
  });
}

function getFolder() {
  const found = DriveApp.getFoldersByName(PHOTO_FOLDER);
  return found.hasNext() ? found.next() : DriveApp.createFolder(PHOTO_FOLDER);
}

// Text that starts with = + - @ would be run as a spreadsheet formula, so it
// is stored as plain text instead. Long text is trimmed.
function clean(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  const s = String(v == null ? '' : v).slice(0, 2000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
