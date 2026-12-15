// ═══════════════════════════════════════════════════════════════════════════
// THE SURVEY FORM
//
// EDIT ME: every question volunteers see is listed in SECTIONS below, in the
// order it appears on screen. To change the wording of a question, change its
// `label`. To change the answers, edit its `options` list. To make a question
// compulsory, add `required: true`.
//
// Each question has a `key`. This is its column name in the spreadsheet.
// Keep keys short, lower case, with no spaces, and never reuse one. If you
// change a key, records saved before the change keep the old column name.
//
// Question types:
//   text      one line of writing
//   textarea  several lines of writing
//   number    a number (add `unit: 'm'` to show the unit)
//   date      a date (fills in today automatically)
//   choice    pick ONE answer from big buttons (tap it again to clear)
//   multi     tick ANY number of answers
//   yesno     Yes / No buttons, with a notes box that opens on Yes
//   heading   not a question: a sub-heading to break up a long section
//
// Extra settings:
//   required: true   must be answered before saving
//   other: true      adds an "Other" answer with a box to say what
//   help: '...'      small grey hint under the question
//   default: '...'   filled in automatically (the volunteer can change it)
//   remember: true   remembers the last answer on this phone (e.g. names)
//   gridref: true    filled in from the phone's GPS as an OS grid reference
//   pictures: [...]  adds a "Show picture" button. List file names from the
//                    img/microhabitats folder, e.g. ['fungi-1.jpg', 'fungi-2.jpg']
// ═══════════════════════════════════════════════════════════════════════════

const WHERE = ['Within the root protection area', 'Up to the edge of the crown', 'Close to the trunk'];

export const SECTIONS = [
  {
    title: 'Step 1. Record',
    fields: [
      { key: 'recorders', type: 'text', label: 'Recorder(s)', required: true, remember: true,
        help: 'Your name, and anyone with you.' },
      { key: 'date', type: 'date', label: 'Date', required: true },

      { type: 'heading', label: 'Location' },
      { key: 'gridref', type: 'text', label: 'W3W / Grid ref', gridref: true,
        help: 'Filled in from your GPS. You can type a what3words address instead.' },
      { key: 'site_name', type: 'text', label: 'Site name', default: 'Ashdown Forest' },
      { key: 'other_id', type: 'text', label: 'Other identifier', help: 'For example a tag number.' },
      { key: 'context', type: 'choice', label: 'Context', other: true,
        options: ['Forest', 'Hedgerow', 'Churchyard'] },

      { type: 'heading', label: 'Identification' },
      { key: 'species', type: 'text', label: 'Species', required: true },

      { type: 'heading', label: 'About the tree' },
      { key: 'girth_m', type: 'number', label: 'Girth (at 1.3 m), in metres', unit: 'm', min: 0, max: 20, step: 0.01,
        help: 'Measured round the trunk, 1.3 m above the ground, in metres.' },
      { key: 'form', type: 'choice', label: 'Form', other: true,
        options: ['Single stem', 'Pollard (working)', 'Pollard (lapsed)', 'Coppice stool',
          'Multi-stemmed', 'Fallen and regrowing'] },
      { key: 'living_status', type: 'choice', label: 'Living status', required: true,
        options: ['Alive', 'Dead', 'Unsure'] },
      { key: 'functional_units', type: 'number', label: 'Number of functional units', min: 0, max: 99, step: 1 },
    ],
  },

  {
    title: 'Tree-related microhabitats',
    help: 'For each one, tap Yes or No. If Yes, add notes: type, number, size and position.',
    fields: [
      { key: 'tm_woodpecker', type: 'yesno', label: 'Woodpecker holes', pictures: ['woodpecker-1.jpg'] },
      { key: 'tm_rot_holes', type: 'yesno', label: 'Trunk rot-holes and hollowing', pictures: ['rot_holes-1.jpg'],
        help: 'Cavity contains decomposed organic material.' },
      { key: 'tm_water_hollows', type: 'yesno', label: 'Water-filled hollows', pictures: ['water_hollows-1.jpg', 'water_hollows-2.jpg'] },
      { key: 'tm_buttress', type: 'yesno', label: 'Buttress root cavity', pictures: ['buttress-1.jpg'] },
      { key: 'tm_insect', type: 'yesno', label: 'Insect galleries / boreholes', pictures: ['insect-1.jpg'] },
      { key: 'tm_bare_wood', type: 'yesno', label: 'Bare wood / fire scar', pictures: ['bare_wood-1.jpg'] },
      { key: 'tm_loose_bark', type: 'yesno', label: 'Loose bark', pictures: ['loose_bark-1.jpg'] },
      { key: 'tm_breaks', type: 'yesno', label: 'Breaks and cracks', pictures: ['breaks-1.jpg', 'breaks-2.jpg'] },
      { key: 'tm_crown_deadwood', type: 'yesno', label: 'Crown deadwood', pictures: ['crown_deadwood-1.jpg', 'crown_deadwood-2.jpg'] },
      { key: 'tm_microsoil', type: 'yesno', label: 'Microsoil', pictures: ['microsoil-1.jpg'], help: 'Within the bark itself, or in hollows.' },
      { key: 'tm_growths', type: 'yesno', label: 'Growths', pictures: ['growths-1.jpg', 'growths-2.jpg'],
        help: "Witches' broom, epicormic shoots, galls, burrs, canker." },
      { key: 'tm_fungi', type: 'yesno', label: 'Fungi', pictures: ['fungi-1.jpg', 'fungi-2.jpg'] },
      { key: 'tm_epiphytes', type: 'yesno', label: 'Plants on the tree (epiphytes)', pictures: ['epiphytes-1.jpg'] },
      { key: 'tm_nests', type: 'yesno', label: 'Bird / rodent nests', pictures: ['nests-1.jpg'] },
      { key: 'tm_sap_run', type: 'yesno', label: 'Sap run', pictures: ['sap_run-1.jpg'] },
    ],
  },

  {
    title: 'Step 2. Assess: roots and soil',
    help: "Factors with potential negative impacts to roots and soil, within 5 metres beyond the edge of the tree's canopy. Leave blank if none.",
    fields: [
      { type: 'heading', label: 'Soil compaction or erosion' },
      { key: 'soil_cause', type: 'multi', label: 'Cause',
        options: ['Vehicular access or parking', 'Footpath', 'Animal congregation'] },
      { key: 'soil_measure', type: 'multi', label: 'Measure',
        options: ['Indicative plants', 'Extensive bare ground', 'Water pooling'] },
      { key: 'soil_where', type: 'multi', label: 'Where', options: WHERE },

      { type: 'heading', label: 'Disturbance and damage' },
      { key: 'disturb_cause', type: 'multi', label: 'Cause', other: true,
        options: ['Ploughing', 'Digging', 'Animals'] },
      { key: 'disturb_where', type: 'multi', label: 'Where', options: WHERE },
    ],
  },

  {
    title: 'Step 2. Assess: the tree (past and present)',
    help: 'Factors with potential negative impacts to the tree. Leave blank if none.',
    fields: [
      { type: 'heading', label: 'Shading' },
      { key: 'shade_cause', type: 'multi', label: 'Cause',
        options: ['Non-native trees', 'Young trees', 'Mature trees', 'Ivy', 'Other shrubs or climbers', 'No shading'] },
      { key: 'shade_measure', type: 'choice', label: 'Measure',
        options: ['On 1–2 sides, but not from above', 'Shaded on 3–4 sides, but not from above',
          'Shaded from above and one or two sides', 'Shaded from above and all aspects'] },
      { key: 'shade_notes', type: 'textarea', label: 'Notes' },

      { type: 'heading', label: 'Damage and cutting' },
      { key: 'damage_cause', type: 'multi', label: 'Cause',
        options: ['Livestock', 'Deer damage', 'Squirrel damage', 'Machinery', 'Vandalism', 'Cutting and pruning'] },
      { key: 'damage_measure', type: 'choice', label: 'Measure',
        options: ['To <1/3 stem circumference', '1/3–2/3 stem circumference', '>2/3 stem circumference'] },
      { key: 'damage_notes', type: 'textarea', label: 'Notes' },

      { type: 'heading', label: 'Instability' },
      { key: 'instability_cause', type: 'multi', label: 'Cause',
        options: ['Major tree surgery', 'Recent failure', 'Lapsed pollard', 'Lapsed coppice'] },
      { key: 'instability_notes', type: 'textarea', label: 'Notes' },
    ],
  },
];

// Shown as the big title on the record card, map pop-up and review screen.
export function summary(a = {}) {
  const title = [a.species || 'Tree', a.other_id ? `#${a.other_id}` : ''].filter(Boolean).join(' ');
  const bits = [];
  if (a.living_status) bits.push(a.living_status);
  if (a.girth_m != null && a.girth_m !== '') bits.push(`girth ${a.girth_m} m`);
  if (a.form) bits.push(a.form === 'Other' && a.form_other ? a.form_other : a.form);
  const tms = allFields().filter(f => f.type === 'yesno' && a[f.key] === 'Yes').length;
  if (tms) bits.push(`${tms} microhabitat${tms > 1 ? 's' : ''}`);
  return { title, line: bits.join(' · ') };
}

// ═══════════════════════════════════════════════════════════════════════════
// Below here is the machinery. You should not need to change it.
// ═══════════════════════════════════════════════════════════════════════════

const OTHER = 'Other';

function allFields() {
  return SECTIONS.flatMap(s => s.fields).filter(f => f.type !== 'heading');
}

/** Spreadsheet columns, in form order: one per question plus notes/other boxes. */
export function csvColumns() {
  const cols = [];
  for (const f of allFields()) {
    cols.push(f.key);
    if (f.type === 'yesno') cols.push(`${f.key}_notes`);
    if (f.other) cols.push(`${f.key}_other`);
  }
  return cols;
}

/** The same order as csvColumns(), as plain text. Lists become "a; b". */
export function csvValues(a = {}) {
  return csvColumns().map((c) => {
    const v = a[c];
    if (Array.isArray(v)) return v.join('; ');
    return v ?? '';
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fieldHtml(f) {
  if (f.type === 'heading') return `<h4 class="q-subhead">${esc(f.label)}</h4>`;
  const req = f.required ? ' <span class="req">required</span>' : '';
  const help = f.help ? `<span class="muted small q-help">${esc(f.help)}</span>` : '';
  const id = `q-${f.key}`;
  const head = `<span class="q-label" id="${id}-label">${esc(f.label)}${req}</span>`;
  const otherBox = f.other
    ? `<input type="text" class="q-input q-other" data-other="${f.key}" maxlength="120" placeholder="Other: please say what" hidden>`
    : '';

  switch (f.type) {
    case 'text': {
      const list = f.suggestions
        ? `<datalist id="${id}-list">${f.suggestions.map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : '';
      return `<label class="q" data-q="${f.key}">${head}${help}
        <input type="text" class="q-input" id="${id}" data-key="${f.key}" maxlength="200"
          ${f.suggestions ? `list="${id}-list" autocomplete="off"` : ''}>${list}</label>`;
    }
    case 'textarea':
      return `<label class="q" data-q="${f.key}">${head}${help}
        <textarea class="q-input" id="${id}" data-key="${f.key}" rows="2" maxlength="500"></textarea></label>`;
    case 'number':
      return `<label class="q" data-q="${f.key}">${head}${help}
        <input type="number" class="q-input q-input--num" id="${id}" data-key="${f.key}" inputmode="decimal"
          ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step ?? 'any'}"></label>`;
    case 'date':
      return `<label class="q" data-q="${f.key}">${head}${help}
        <input type="date" class="q-input q-input--num" id="${id}" data-key="${f.key}"></label>`;
    case 'choice':
    case 'multi': {
      const opts = [...f.options, ...(f.other ? [OTHER] : [])];
      return `<div class="q" data-q="${f.key}" role="group" aria-labelledby="${id}-label">${head}${help}
        <div class="pills" data-key="${f.key}" data-type="${f.type}">
          ${opts.map(o => `<button type="button" class="opt" aria-pressed="false" data-val="${esc(o)}">${
            f.type === 'multi' ? '<span class="opt__tick" aria-hidden="true"></span>' : ''}${esc(o)}</button>`).join('')}
        </div>${otherBox}</div>`;
    }
    case 'yesno':
      return `<div class="q q--yn" data-q="${f.key}" role="group" aria-labelledby="${id}-label">
        <div class="yn-row">${head}
          <div class="pills pills--yn" data-key="${f.key}" data-type="choice">
            <button type="button" class="opt" aria-pressed="false" data-val="Yes">Yes</button>
            <button type="button" class="opt" aria-pressed="false" data-val="No">No</button>
          </div></div>${help}${picturesHtml(f)}
        <textarea class="q-input" data-key="${f.key}_notes" rows="2" maxlength="300"
          placeholder="Notes: type, number, size, position" hidden></textarea></div>`;
    default:
      return '';
  }
}

function picturesHtml(f) {
  if (!f.pictures || !f.pictures.length) return '';
  const word = f.pictures.length > 1 ? 'pictures' : 'picture';
  return `<button type="button" class="q-pic-btn" aria-expanded="false" data-show="Show ${word}" data-hide="Hide ${word}">Show ${word}</button>
    <div class="q-pics" hidden>${f.pictures.map(n =>
      `<img src="img/microhabitats/${esc(n)}" alt="Example: ${esc(f.label)}" loading="lazy">`).join('')}</div>`;
}

/** Build the questions inside `host`, and wire the buttons. */
export function render(host) {
  host.innerHTML = SECTIONS.map(s => `
    <section class="q-section">
      <h3 class="q-section__title">${esc(s.title)}</h3>
      ${s.help ? `<p class="muted small">${esc(s.help)}</p>` : ''}
      ${s.fields.map(fieldHtml).join('')}
    </section>`).join('');

  host.addEventListener('click', (e) => {
    const pic = e.target.closest('.q-pic-btn');
    if (pic) {
      const open = pic.getAttribute('aria-expanded') !== 'true';
      pic.setAttribute('aria-expanded', String(open));
      pic.textContent = open ? pic.dataset.hide : pic.dataset.show;
      pic.nextElementSibling.hidden = !open;
      return;
    }
    const btn = e.target.closest(".opt");
    if (!btn) return;
    const group = btn.parentElement;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    if (group.dataset.type === 'choice') {
      group.querySelectorAll(".opt").forEach(b => b.setAttribute('aria-pressed', 'false'));
    }
    btn.setAttribute('aria-pressed', String(on));
    syncExtras(host, group.dataset.key);
  });
}

// Show the "Other" box or the microhabitat notes box only when they apply.
function syncExtras(host, key) {
  const picked = pickedValues(host, key);
  const other = host.querySelector(`[data-other="${key}"]`);
  if (other) other.hidden = !picked.includes(OTHER);
  const notes = host.querySelector(`textarea[data-key="${key}_notes"]`);
  if (notes) notes.hidden = !picked.includes('Yes');
}

function pickedValues(host, key) {
  return [...host.querySelectorAll(`.pills[data-key="${key}"] .opt[aria-pressed="true"]`)].map(b => b.dataset.val);
}

/** Clear every answer and put the defaults back. */
export function reset(host, remembered = {}) {
  host.querySelectorAll(".opt").forEach(b => b.setAttribute('aria-pressed', 'false'));
  // Only the boxes that open on "Other" or a microhabitat "Yes" start hidden.
  host.querySelectorAll('[data-other], .q--yn textarea').forEach(el => { el.value = ''; el.hidden = true; });
  for (const f of allFields()) {
    const el = host.querySelector(`[data-key="${f.key}"]`);
    if (!el || el.classList.contains('pills')) continue;
    el.value = f.type === 'date' ? todayISO()
      : f.remember && remembered[f.key] ? remembered[f.key]
      : f.default ?? '';
    if (f.gridref) el.dataset.auto = 'true';
  }
}

/** Put a saved tree's answers back into the form, for editing. */
export function fill(host, a = {}, lat, lon) {
  reset(host);
  for (const f of allFields()) {
    const v = a[f.key];
    if (f.type === 'choice' || f.type === 'multi' || f.type === 'yesno') {
      const vals = Array.isArray(v) ? v : (v ? [v] : []);
      host.querySelectorAll(`.pills[data-key="${f.key}"] .opt`)
        .forEach(b => b.setAttribute('aria-pressed', String(vals.includes(b.dataset.val))));
      if (f.type === 'yesno') {
        host.querySelector(`textarea[data-key="${f.key}_notes"]`).value = a[`${f.key}_notes`] || '';
      }
      if (f.other) host.querySelector(`[data-other="${f.key}"]`).value = a[`${f.key}_other`] || '';
      syncExtras(host, f.key);
      continue;
    }
    const el = host.querySelector(`[data-key="${f.key}"]`);
    if (!el) continue;
    el.value = v == null ? '' : String(v);
    // A grid ref that still matches the saved position keeps following the
    // location if the tree is moved; one the volunteer typed is left alone.
    if (f.gridref) el.dataset.auto = String(!el.value || (lat != null && el.value === osGridRef(lat, lon)));
  }
}

/** Fill the grid reference from GPS, unless the volunteer has typed their own. */
export function setLocation(host, lat, lon) {
  for (const f of allFields().filter(x => x.gridref)) {
    const el = host.querySelector(`[data-key="${f.key}"]`);
    if (!el) continue;
    if (el.value && el.dataset.auto !== 'true') continue;
    el.value = osGridRef(lat, lon) || '';
    el.dataset.auto = 'true';
    if (!el.dataset.wired) {
      el.dataset.wired = '1';
      el.addEventListener('input', () => { el.dataset.auto = 'false'; });
    }
  }
}

/** Read every answer into a plain object, ready to save. */
export function read(host) {
  const a = {};
  for (const f of allFields()) {
    if (f.type === 'choice' || f.type === 'multi' || f.type === 'yesno') {
      const vals = pickedValues(host, f.key);
      a[f.key] = f.type === 'multi' ? vals : (vals[0] || '');
      if (f.type === 'yesno' && vals[0] === 'Yes') {
        a[`${f.key}_notes`] = host.querySelector(`textarea[data-key="${f.key}_notes"]`).value.trim();
      }
      if (f.other && vals.includes(OTHER)) {
        a[`${f.key}_other`] = host.querySelector(`[data-other="${f.key}"]`).value.trim();
      }
      continue;
    }
    const el = host.querySelector(`[data-key="${f.key}"]`);
    if (!el) continue;
    if (f.type === 'number') {
      const v = parseFloat(el.value);
      a[f.key] = Number.isFinite(v) ? v : null;
    } else {
      a[f.key] = el.value.trim();
    }
  }
  return a;
}

/** The answers worth remembering for next time (e.g. recorder names). */
export function rememberable(a) {
  const out = {};
  for (const f of allFields()) if (f.remember && a[f.key]) out[f.key] = a[f.key];
  return out;
}

/** Returns null if all is well, or { key, message } for the first problem. */
export function validate(a) {
  for (const f of allFields()) {
    const v = a[f.key];
    const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
    if (f.required && empty) return { key: f.key, message: `Please answer “${f.label}”.` };
    if (f.type === 'number' && v != null) {
      if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) {
        return { key: f.key, message: `“${f.label}” should be between ${f.min} and ${f.max}${f.unit ? ` ${f.unit}` : ''}.` };
      }
    }
  }
  return null;
}

/** Scroll to a question and make it glow briefly, so nobody hunts for it. */
export function highlight(host, key) {
  const el = host.querySelector(`[data-q="${key}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('q--flag');
  setTimeout(() => el.classList.remove('q--flag'), 2500);
}

// ── OS grid reference from GPS ─────────────────────────────────────────────
// WGS84 -> OSGB36 by Helmert transform, then Transverse Mercator. Good to a
// few metres, which is better than a phone GPS anyway.
export function osGridRef(lat, lon) {
  const rad = Math.PI / 180;
  // 1. WGS84 lat/lon to cartesian
  const a1 = 6378137, b1 = 6356752.314245;
  const e1 = 1 - (b1 * b1) / (a1 * a1);
  const phi = lat * rad, lam = lon * rad;
  const nu1 = a1 / Math.sqrt(1 - e1 * Math.sin(phi) ** 2);
  const x1 = nu1 * Math.cos(phi) * Math.cos(lam);
  const y1 = nu1 * Math.cos(phi) * Math.sin(lam);
  const z1 = (1 - e1) * nu1 * Math.sin(phi);
  // 2. Helmert to OSGB36
  const tx = -446.448, ty = 125.157, tz = -542.060, s = 20.4894e-6;
  const rx = (-0.1502 / 3600) * rad, ry = (-0.2470 / 3600) * rad, rz = (-0.8421 / 3600) * rad;
  const x2 = tx + (1 + s) * x1 - rz * y1 + ry * z1;
  const y2 = ty + rz * x1 + (1 + s) * y1 - rx * z1;
  const z2 = tz - ry * x1 + rx * y1 + (1 + s) * z1;
  // 3. Cartesian to Airy 1830 lat/lon
  const a = 6377563.396, b = 6356256.909;
  const e2 = 1 - (b * b) / (a * a);
  const p = Math.sqrt(x2 * x2 + y2 * y2);
  let ph = Math.atan2(z2, p * (1 - e2)), prev = 2 * Math.PI;
  while (Math.abs(ph - prev) > 1e-12) {
    const nu = a / Math.sqrt(1 - e2 * Math.sin(ph) ** 2);
    prev = ph;
    ph = Math.atan2(z2 + e2 * nu * Math.sin(ph), p);
  }
  const la = Math.atan2(y2, x2);
  // 4. Transverse Mercator (National Grid)
  const F0 = 0.9996012717, ph0 = 49 * rad, la0 = -2 * rad, N0 = -100000, E0 = 400000;
  const n = (a - b) / (a + b);
  const sinP = Math.sin(ph), cosP = Math.cos(ph), tanP = Math.tan(ph);
  const nu = a * F0 / Math.sqrt(1 - e2 * sinP * sinP);
  const rho = a * F0 * (1 - e2) / Math.pow(1 - e2 * sinP * sinP, 1.5);
  const eta2 = nu / rho - 1;
  const dP = ph - ph0, sP = ph + ph0;
  const M = b * F0 * (
    (1 + n + 1.25 * n * n + 1.25 * n ** 3) * dP
    - (3 * n + 3 * n * n + 2.625 * n ** 3) * Math.sin(dP) * Math.cos(sP)
    + (1.875 * n * n + 1.875 * n ** 3) * Math.sin(2 * dP) * Math.cos(2 * sP)
    - (35 / 24) * n ** 3 * Math.sin(3 * dP) * Math.cos(3 * sP));
  const I = M + N0;
  const II = (nu / 2) * sinP * cosP;
  const III = (nu / 24) * sinP * cosP ** 3 * (5 - tanP ** 2 + 9 * eta2);
  const IIIA = (nu / 720) * sinP * cosP ** 5 * (61 - 58 * tanP ** 2 + tanP ** 4);
  const IV = nu * cosP;
  const V = (nu / 6) * cosP ** 3 * (nu / rho - tanP ** 2);
  const VI = (nu / 120) * cosP ** 5 * (5 - 18 * tanP ** 2 + tanP ** 4 + 14 * eta2 - 58 * tanP ** 2 * eta2);
  const dL = la - la0;
  const N = I + II * dL ** 2 + III * dL ** 4 + IIIA * dL ** 6;
  const E = E0 + IV * dL + V * dL ** 3 + VI * dL ** 5;
  // 5. Grid letters
  if (!(E >= 0 && E < 700000 && N >= 0 && N < 1300000)) return null;
  const e100k = Math.floor(E / 100000), n100k = Math.floor(N / 100000);
  let l1 = (19 - n100k) - (19 - n100k) % 5 + Math.floor((e100k + 10) / 5);
  let l2 = (19 - n100k) * 5 % 25 + e100k % 5;
  if (l1 > 7) l1++;
  if (l2 > 7) l2++;
  const letters = String.fromCharCode(l1 + 65) + String.fromCharCode(l2 + 65);
  const pad = (v) => String(Math.floor(v % 100000)).padStart(5, '0');
  return `${letters} ${pad(E)} ${pad(N)}`;
}
