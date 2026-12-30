/**
 * Prosody Workbench — Full-Stack Client Controller
 * Connects to /api/scan, /api/search, /api/complete, and /api/atlas.
 */

const state = {
  activeTab: 'editor',
  atlas: null,
  scanResult: null,
  activeLineIdx: 0,
  targetMeter: 'auto',
  manualStress: {},   // "lineIdx:sylIdx" -> 0|1|2
  variantChoice: {},  // "lineIdx:wordIdx" -> variantIdx
  manualCaesura: [],  // ["lineIdx:sylIdx", ...]
  atlasFilter: 'all',
  matrixFoot: 'iamb',
  matrixLen: 5,
  isPlaying: false,
  playTimers: [],
  scanTimer: null,
  searchTimer: null,
};

// ============================================================================
// UTILITIES
// ============================================================================
const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function patToMarks(pat, footSize = 0) {
  let out = '';
  for (let i = 0; i < pat.length; i++) {
    if (footSize > 0 && i > 0 && i % footSize === 0) out += ' | ';
    else if (i > 0) out += ' ';
    const c = pat[i];
    out += c === '1' ? '´' : c === '2' ? '`' : '˘';
  }
  return out;
}

// ============================================================================
// THEME TOGGLE
// ============================================================================
function initTheme() {
  const saved = localStorage.getItem('prosody-theme') || 'light';
  applyTheme(saved);
  $('theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem('prosody-theme', next);
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme-toggle').textContent = theme === 'dark' ? 'Light' : 'Dark';
}

// ============================================================================
// WEB AUDIO RHYTHM SYNTHESIZER
// ============================================================================
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playBeat(stressLevel) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const freq = stressLevel === 1 ? 410 : stressLevel === 2 ? 305 : 195;
  const peak = stressLevel === 1 ? 0.34 : stressLevel === 2 ? 0.22 : 0.12;
  const dur = stressLevel === 1 ? 0.13 : 0.08;

  osc.type = stressLevel === 1 ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + dur);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

function stopPlayback() {
  state.playTimers.forEach((t) => clearTimeout(t));
  state.playTimers = [];
  state.isPlaying = false;
  document.querySelectorAll('.syl-btn.is-playing').forEach((el) => el.classList.remove('is-playing'));
  $('play-line-btn').innerHTML = '&#9654; Hear Line';
  $('play-all-btn').innerHTML = '&#9654; Hear Poem';
}

function playPattern(pat) {
  if (!pat) return;
  stopPlayback();
  const bpm = Number($('bpm-slider').value || 140);
  const stepMs = Math.round(60000 / bpm);
  state.isPlaying = true;
  for (let i = 0; i < pat.length; i++) {
    const lvl = pat[i] === '1' ? 1 : pat[i] === '2' ? 2 : 0;
    state.playTimers.push(setTimeout(() => playBeat(lvl), i * stepMs));
  }
  state.playTimers.push(setTimeout(() => { state.isPlaying = false; }, pat.length * stepMs + 160));
}

function playScannedLines(linesToPlay, buttonId) {
  if (state.isPlaying) {
    stopPlayback();
    return;
  }
  if (!linesToPlay || !linesToPlay.length) return;
  const bpm = Number($('bpm-slider').value || 140);
  const stepMs = Math.round(60000 / bpm);
  state.isPlaying = true;
  $(buttonId).innerHTML = '&#9632; Stop';

  let cursorMs = 0;
  for (const line of linesToPlay) {
    const caesuraSet = new Set(line.caesuraAfter || []);
    for (const syl of line.syllables) {
      const scheduled = cursorMs;
      state.playTimers.push(
        setTimeout(() => {
          document.querySelectorAll('.syl-btn.is-playing').forEach((el) => el.classList.remove('is-playing'));
          const btn = $(`syl-${line.lineIdx}-${syl.globalIdx}`);
          if (btn) btn.classList.add('is-playing');
          playBeat(syl.stress);
        }, scheduled)
      );
      cursorMs += stepMs;
      if (caesuraSet.has(syl.globalIdx)) {
        cursorMs += Math.round(stepMs * 0.55); // audible caesura breath pause
      }
    }
    cursorMs += Math.round(stepMs * 0.9); // line break pause
  }
  state.playTimers.push(setTimeout(stopPlayback, cursorMs + 150));
}

// ============================================================================
// API CALLS
// ============================================================================
async function fetchAtlas() {
  const res = await fetch('/api/atlas');
  state.atlas = await res.json();
  const s = state.atlas.stats;
  $('dict-stats-line').textContent =
    `Backed by the complete CMU Pronouncing Dictionary (${s.uniqueWords.toLocaleString()} words · ${s.totalPronunciations.toLocaleString()} pronunciations · ${s.rhymeClasses.toLocaleString()} rhyme classes) + G2P fallback`;

  // Populate presets dropdown
  const sel = $('preset-select');
  for (const [key, preset] of Object.entries(state.atlas.presets)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = preset.label;
    sel.appendChild(opt);
  }

  renderSearchFootChips();
  renderMatrix();
  renderAtlasCards();

  // Load Sonnet 18 opening quatrain + full preset on boot
  loadPreset('sonnet18');
}

async function runScan() {
  const text = $('poem-input').value;
  const res = await fetch('/api/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      targetMeter: state.targetMeter,
      manualStress: state.manualStress,
      variantChoice: state.variantChoice,
      manualCaesura: state.manualCaesura,
    }),
  });
  state.scanResult = await res.json();
  if (state.activeLineIdx >= state.scanResult.lines.length) {
    state.activeLineIdx = 0;
  }
  renderScanUI();
  runCompleter();
}

function scheduleScan(delay = 140) {
  clearTimeout(state.scanTimer);
  state.scanTimer = setTimeout(runScan, delay);
}

async function runCompleter() {
  const lines = state.scanResult?.lines || [];
  const active = lines[state.activeLineIdx];
  if (!active) {
    $('completer-badge').textContent = '';
    $('completer-status').textContent = 'Type a partial line above to generate metrical completions.';
    $('completer-results').innerHTML = '';
    return;
  }

  const meterKey = state.targetMeter !== 'auto'
    ? state.targetMeter
    : (active.comparison?.key || 'iamb:5');
  const rhymeWith = $('completer-rhyme').value.trim();

  const res = await fetch('/api/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      line: active.text,
      targetMeter: meterKey,
      rhymeWith,
      limit: 20,
    }),
  });
  const data = await res.json();

  if (data.complete) {
    $('completer-badge').textContent = `${data.currentSyllables}/${data.targetSyllables} complete`;
    $('completer-status').textContent = `Line ${state.activeLineIdx + 1} already meets ${data.meterName}. Lock a longer meter or trim the line to test completions.`;
    $('completer-results').innerHTML = '';
    return;
  }

  $('completer-badge').textContent = `Need ${data.neededMarks}`;
  $('completer-status').textContent =
    `${data.meterName}: ${data.currentSyllables}/${data.targetSyllables} syllables. ` +
    (data.isPartialChunk
      ? `Showing next ${data.stepPattern.length}-syllable steps (${data.neededDaDum} remaining):`
      : `Add ${data.neededPattern.length} syllable${data.neededPattern.length === 1 ? '' : 's'} (${data.neededDaDum})${data.rhymeWith ? ` rhyming with "${data.rhymeWith}"` : ''}:`);

  if (!data.suggestions.length) {
    $('completer-results').innerHTML = `<span class="card-hint">No completions found matching both meter and rhyme target. Try clearing the rhyme filter.</span>`;
    return;
  }

  $('completer-results').innerHTML = data.suggestions
    .map(
      (s) => `
      <button class="suggest-chip" data-append="${esc(s.text)}" title="Append '${esc(s.text)}' (${esc(s.marks)}) to Line ${state.activeLineIdx + 1}">
        + ${esc(s.text)}
      </button>
    `
    )
    .join('');

  $('completer-results').querySelectorAll('[data-append]').forEach((btn) => {
    btn.addEventListener('click', () => appendToActiveLine(btn.dataset.append));
  });
}

// ============================================================================
// RENDER — VIEW 1: SCANSION EDITOR, METERS, FORMS & ARPABET INSPECTOR
// ============================================================================
function renderScanUI() {
  const data = state.scanResult;
  const hasManual =
    Object.keys(state.manualStress).length > 0 ||
    Object.keys(state.variantChoice).length > 0 ||
    state.manualCaesura.length > 0;
  $('reset-overrides').classList.toggle('hidden', !hasManual);

  if (!data || !data.lines.length) {
    $('scansion-lines').innerHTML = `<p class="card-hint">Type any word, phrase, or poem above to scan it against the 135,000-entry CMU Pronouncing Dictionary.</p>`;
    $('meter-rankings').innerHTML = '';
    $('short-fit-box').classList.add('hidden');
    $('rhyme-summary').innerHTML = '';
    $('form-validators').innerHTML = '';
    $('arpabet-table').innerHTML = '';
    $('line-pills').innerHTML = '';
    return;
  }

  // 1. Render Interactive Scansion Lines
  $('scansion-lines').innerHTML = data.lines
    .map((line, idx) => {
      const cmp = line.comparison;
      const footSize = cmp ? cmp.footSize : 2;
      const clashSet = new Set(cmp ? cmp.clashes : []);
      const caesuraSet = new Set(line.caesuraAfter || []);
      const rhymeDet = data.rhyme.details[idx];
      const isActive = idx === state.activeLineIdx;

      const scoreCls = !cmp
        ? 'pill-accent'
        : cmp.percent >= 80
        ? 'pill-ok'
        : cmp.percent >= 60
        ? 'pill-warn'
        : 'pill-err';

      // Build syllables + foot bars + clickable caesura gaps + heteronym POS buttons
      let strip = '';
      line.syllables.forEach((syl, sIdx) => {
        // Foot boundary bar
        if (sIdx > 0 && footSize > 0 && sIdx % footSize === 0) {
          strip += `<span class="foot-divider" title="Foot boundary"></span>`;
        }

        const mark = syl.stress === 1 ? '´' : syl.stress === 2 ? '`' : '˘';
        const clashCls = clashSet.has(sIdx) ? 'is-clash' : '';
        const barCls = clashSet.has(sIdx) ? `bar-${syl.stress} bar-clash` : `bar-${syl.stress}`;
        const wordObj = line.words[syl.wordIndex];
        const tooltip = `${wordObj?.arpabet || ''} (${syl.source === 'cmudict' ? 'CMUdict' : 'G2P fallback'}) · Click to toggle stress`;

        strip += `
          <button id="syl-${idx}-${syl.globalIdx}"
            class="syl-btn st-${syl.stress} ${clashCls}"
            data-syl-toggle="${idx}:${syl.globalIdx}"
            title="${esc(tooltip)}">
            <span class="syl-mark">${mark}</span>
            <span class="syl-text">${esc(syl.text)}${syl.sylIndex < syl.wordSylCount - 1 ? '<span style="opacity:.35">&middot;</span>' : ''}${syl.source === 'g2p' && syl.sylIndex === 0 ? '<sup class="g2p-dot" title="Rule-based G2P fallback">*</sup>' : ''}</span>
            <span class="syl-bar ${barCls}"></span>
          </button>
        `;

        // Heteronym / multi-variant badge after last syllable of word
        if (wordObj && wordObj.variants.length > 1 && syl.sylIndex === syl.wordSylCount - 1) {
          const vLabel = wordObj.posTag ? wordObj.posTag : `v${wordObj.variantIndex + 1}/${wordObj.variants.length}`;
          strip += `
            <button class="pos-alt-btn" data-var-cycle="${idx}:${wordObj.wIdx}"
              title="${esc(wordObj.disambiguationNote || 'Multiple CMUdict pronunciations')} — Click to cycle (${wordObj.variants.length} variants)">
              ${esc(vLabel)}
            </button>
          `;
        }

        // Clickable caesura toggle between words (after word-final syllable, excluding end of line)
        const isEndOfWord = syl.sylIndex === syl.wordSylCount - 1;
        const isNotLastSyl = sIdx < line.syllables.length - 1;
        if (isEndOfWord && isNotLastSyl) {
          const hasCaesura = caesuraSet.has(syl.globalIdx);
          strip += `
            <button class="caesura-btn ${hasCaesura ? 'is-on' : ''}"
              data-caesura-toggle="${idx}:${syl.globalIdx}"
              title="${hasCaesura ? 'Caesura (medial pause) — click to remove' : 'Click to insert caesura (||)'}">
              ${hasCaesura ? '||' : '&middot;'}
            </button>
          `;
        }
      });

      const licensePills = (cmp?.licenses || [])
        .map((lic) => `<span class="pill pill-sec">${esc(lic.label)}</span>`)
        .join('');

      return `
        <div class="line-row ${isActive ? 'is-active' : ''}" data-select-line="${idx}">
          <div class="line-meta">
            <div class="line-meta-left">
              <span class="pill mono">L${idx + 1}</span>
              ${rhymeDet && rhymeDet.slant !== '-' ? `<span class="rhyme-tag ${rhymeDet.isSlant ? 'is-slant' : ''}" title="End rhyme: ${esc(rhymeDet.word)} (${esc(rhymeDet.rhymeKey)})${rhymeDet.isSlant ? ' · slant rhyme' : ''}">${esc(rhymeDet.slant)}</span>` : ''}
              <span class="card-hint mono">${line.syllableCount} syl &middot; ${esc(line.daDum)}</span>
            </div>
            <div class="line-meta-right">
              ${cmp ? `<span class="pill ${scoreCls}">${esc(cmp.meterName)} &middot; ${cmp.percent}%</span>` : ''}
            </div>
          </div>
          <div class="syl-strip">${strip}</div>
          ${licensePills ? `<div class="license-row">${licensePills}</div>` : ''}
        </div>
      `;
    })
    .join('');

  // Bind line/syllable/variant/caesura events
  $('scansion-lines').querySelectorAll('[data-select-line]').forEach((el) => {
    el.addEventListener('click', () => {
      state.activeLineIdx = Number(el.dataset.selectLine);
      renderScanUI();
      runCompleter();
    });
  });
  $('scansion-lines').querySelectorAll('[data-syl-toggle]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const [lIdx, sIdx] = btn.dataset.sylToggle.split(':').map(Number);
      const syl = state.scanResult.lines[lIdx]?.syllables[sIdx];
      if (!syl) return;
      const next = syl.stress === 0 ? 1 : syl.stress === 1 ? 2 : 0;
      state.manualStress[`${lIdx}:${sIdx}`] = next;
      playBeat(next);
      runScan();
    });
  });
  $('scansion-lines').querySelectorAll('[data-var-cycle]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const key = btn.dataset.varCycle;
      const [lIdx, wIdx] = key.split(':').map(Number);
      const wObj = state.scanResult.lines[lIdx]?.words[wIdx];
      if (!wObj) return;
      state.variantChoice[key] = (wObj.variantIndex + 1) % wObj.variants.length;
      // Clear manual stress on that line since syllable count may change
      Object.keys(state.manualStress).forEach((k) => {
        if (k.startsWith(`${lIdx}:`)) delete state.manualStress[k];
      });
      runScan();
    });
  });
  $('scansion-lines').querySelectorAll('[data-caesura-toggle]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const key = btn.dataset.caesuraToggle;
      const i = state.manualCaesura.indexOf(key);
      if (i >= 0) state.manualCaesura.splice(i, 1);
      else state.manualCaesura.push(key);
      runScan();
    });
  });

  // 2. Active Line Selector Pills & Meter Rankings
  const activeLine = data.lines[state.activeLineIdx];
  $('active-line-label').textContent = state.activeLineIdx + 1;
  $('inspector-line-label').textContent = state.activeLineIdx + 1;

  $('line-pills').innerHTML = data.lines.length > 1
    ? data.lines
        .map(
          (_, idx) =>
            `<button class="btn ${idx === state.activeLineIdx ? 'btn-primary' : 'btn-ghost'} mono" data-pick-line="${idx}">L${idx + 1}</button>`
        )
        .join('')
    : '';
  $('line-pills').querySelectorAll('[data-pick-line]').forEach((b) => {
    b.addEventListener('click', () => {
      state.activeLineIdx = Number(b.dataset.pickLine);
      renderScanUI();
      runCompleter();
    });
  });

  // Short-phrase exact foot & meter slot fit
  const fit = activeLine.shortFit;
  const fitBox = $('short-fit-box');
  if (fit && (fit.exactFeet.length || fit.slots.length)) {
    fitBox.classList.remove('hidden');
    let html = '';
    if (fit.exactFeet.length) {
      html += `
        <div>
          <div class="subpanel-title" style="margin-bottom:6px">Exact Metrical Foot</div>
          <div class="chip-wrap">
            ${fit.exactFeet
              .map(
                (f) => `<span class="pill pill-accent"><strong>${esc(f.name)}</strong> <span class="mono">${esc(f.marks)}</span> (${esc(f.mnemonic)})</span>`
              )
              .join('')}
          </div>
          <p class="card-hint" style="margin-top:6px">${esc(fit.exactFeet[0].feel)}</p>
        </div>
      `;
    }
    if (fit.slots.length) {
      html += `
        <div>
          <div class="subpanel-title" style="margin-bottom:6px">Where This Phrase Fits Inside Full Meters</div>
          <div class="meter-rankings">
            ${fit.slots
              .map((sl) => {
                let visual = '';
                for (let i = 0; i < sl.fullPat.length; i++) {
                  if (i > 0 && i % sl.footLen === 0) visual += `<span style="opacity:.35;margin:0 2px">|</span>`;
                  const ch = sl.fullPat[i] === '1' ? '´' : '˘';
                  const inSlot = i >= sl.startIndex && i < sl.startIndex + sl.length;
                  visual += inSlot ? `<span class="slot-hit">${ch}</span>` : `<span style="padding:0 1px;opacity:.6">${ch}</span>`;
                }
                return `
                  <button class="slot-btn" data-lock-meter="${esc(sl.key)}">
                    <span><strong>${esc(sl.meterName)}</strong> <span class="card-hint">(from foot ${sl.footStart})</span></span>
                    <span class="mono">${visual}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }
    fitBox.innerHTML = html;
    fitBox.querySelectorAll('[data-lock-meter]').forEach((b) => {
      b.addEventListener('click', () => lockTargetMeter(b.dataset.lockMeter));
    });
  } else {
    fitBox.classList.add('hidden');
  }

  // Ranked meters list
  $('meter-rankings').innerHTML = (activeLine.topMeters || [])
    .map((m, idx) => {
      const isSelected = activeLine.comparison && activeLine.comparison.key === m.key;
      const color = m.percent >= 80 ? 'var(--ok)' : m.percent >= 60 ? 'var(--warn)' : 'var(--muted)';
      return `
        <button class="rank-btn ${isSelected ? 'is-selected' : ''}" data-lock-meter="${esc(m.key)}">
          <div class="rank-top">
            <div class="inline-controls">
              <span class="mono card-hint">#${idx + 1}</span>
              <strong>${esc(m.meterName)}</strong>
              ${m.licenses.slice(0, 2).map((l) => `<span class="pill">${esc(l.label)}</span>`).join('')}
            </div>
            <span class="mono" style="font-weight:700;color:${color}">${m.percent}%</span>
          </div>
          <div class="rank-bottom">
            <span class="mono card-hint">${esc(m.expectedMarks)}</span>
            <div class="progress-track">
              <div class="progress-fill" style="width:${m.percent}%;background:${color}"></div>
            </div>
          </div>
        </button>
      `;
    })
    .join('');
  $('meter-rankings').querySelectorAll('[data-lock-meter]').forEach((b) => {
    b.addEventListener('click', () => lockTargetMeter(b.dataset.lockMeter));
  });

  // 3. Rhyme Scheme & Whole-Poem Form Validators
  const rhyme = data.rhyme;
  $('rhyme-summary').innerHTML = `
    <div class="card-head" style="align-items:center">
      <span class="subpanel-title">Detected Rhyme Scheme (${data.lineCount} line${data.lineCount === 1 ? '' : 's'})</span>
      <span class="pill ${rhyme.isRhymed ? 'pill-sec' : ''}">${rhyme.isRhymed ? 'Rhymed' : 'Unrhymed'}</span>
    </div>
    <div class="rhyme-code mono">${esc(rhyme.strict || '—')}</div>
    ${rhyme.slant !== rhyme.strict ? `<div class="card-hint mono">With slant rhymes: ${esc(rhyme.slant)}</div>` : ''}
    <div class="chip-wrap">
      ${rhyme.details
        .map(
          (d, i) =>
            `<span class="pill mono">L${i + 1} ${esc(d.word || '—')} <strong>${esc(d.slant)}</strong></span>`
        )
        .join('')}
    </div>
  `;

  if (data.forms && data.forms.length) {
    $('form-validators').innerHTML = data.forms
      .slice(0, 5)
      .map(
        (f) => `
        <div class="form-card ${f.passed ? 'is-pass' : ''}">
          <div class="form-head">
            <div>
              <strong>${esc(f.name)}</strong>
              <div class="card-hint">${esc(f.summary)}</div>
            </div>
            <span class="pill ${f.passed ? 'pill-ok' : f.score >= 70 ? 'pill-warn' : ''}">${f.passed ? 'MATCH' : `${f.score}%`}</span>
          </div>
          <ul class="form-checks">
            ${f.checks
              .map(
                (c) => `
                <li class="form-check-item">
                  <span>${c.passed ? '&#10003;' : '&#10007;'} ${esc(c.label)}</span>
                  <span class="mono card-hint">${esc(c.detail)}</span>
                </li>
              `
              )
              .join('')}
          </ul>
        </div>
      `
      )
      .join('');
  } else {
    $('form-validators').innerHTML = `<p class="card-hint">Add 2 or more lines to evaluate whole-poem forms (Sonnets, Blank Verse, Ballad Meter, Limericks, Villanelle, Spenserian Stanza).</p>`;
  }

  // 4. ARPABET & Source Inspector for Active Line
  $('arpabet-table').innerHTML = activeLine.words
    .map(
      (w) => `
      <div class="arp-row">
        <div class="inline-controls">
          <span class="arp-word">${esc(w.word)}</span>
          <span class="pill ${w.source === 'cmudict' ? 'pill-ok' : 'pill-warn'}">${w.source === 'cmudict' ? 'CMUdict' : 'G2P fallback'}</span>
          ${w.posTag ? `<span class="pill pill-sec">${esc(w.posTag)}</span>` : ''}
          ${w.disambiguationNote ? `<span class="card-hint">${esc(w.disambiguationNote)}</span>` : ''}
        </div>
        <div class="inline-controls">
          <span class="arp-phones mono">${esc(w.arpabet)}</span>
          <span class="pill mono">${esc(patToMarks(w.stress))}</span>
        </div>
      </div>
    `
    )
    .join('');
}

function lockTargetMeter(key) {
  state.targetMeter = key;
  const sel = $('target-meter');
  if (!Array.from(sel.options).some((o) => o.value === key)) {
    const [footId, count] = key.split(':');
    const foot = state.atlas?.feet.find((f) => f.id === footId);
    const len = state.atlas?.lineLengths[Number(count) - 1];
    if (foot && len) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = `${foot.adj} ${len.name}`;
      sel.appendChild(opt);
    }
  }
  sel.value = key;
  runScan();
}

function loadPreset(key) {
  const preset = state.atlas?.presets?.[key];
  if (!preset) return;
  stopPlayback();
  state.manualStress = {};
  state.variantChoice = {};
  state.manualCaesura = [];
  state.activeLineIdx = 0;
  $('poem-input').value = preset.text;
  $('preset-select').value = key;
  lockTargetMeter(preset.meter || 'auto');
}

function appendToActiveLine(textToAdd) {
  const ta = $('poem-input');
  const rawLines = ta.value.split(/\r?\n/);
  let nonEmpty = 0;
  for (let i = 0; i < rawLines.length; i++) {
    if (rawLines[i].trim().length > 0) {
      if (nonEmpty === state.activeLineIdx) {
        rawLines[i] = rawLines[i].trimEnd() + ' ' + textToAdd;
        break;
      }
      nonEmpty++;
    }
  }
  ta.value = rawLines.join('\n');
  runScan();
}

// ============================================================================
// RENDER — VIEW 2: REVERSE METRICAL & RHYME SEARCH
// ============================================================================
function renderSearchFootChips() {
  if (!state.atlas) return;
  const quick = ['iamb', 'trochee', 'spondee', 'anapest', 'dactyl', 'amphibrach', 'cretic', 'choriamb', 'paeon1'];
  $('search-foot-chips').innerHTML = quick
    .map((id) => {
      const f = state.atlas.feet.find((x) => x.id === id);
      if (!f) return '';
      return `<button class="btn btn-ghost" data-set-pat="${esc(f.pattern)}">${esc(f.name.split(' ')[0])} <span class="mono" style="color:var(--accent)">${esc(patToMarks(f.pattern))}</span></button>`;
    })
    .join('');
  $('search-foot-chips').querySelectorAll('[data-set-pat]').forEach((b) => {
    b.addEventListener('click', () => {
      $('search-pattern').value = b.dataset.setPat;
      $('search-like').value = '';
      runSearch();
    });
  });
}

async function runSearch() {
  const qs = new URLSearchParams();
  const pat = $('search-pattern').value.trim();
  const rhyme = $('search-rhyme').value.trim();
  const like = $('search-like').value.trim();
  const syl = $('search-syllables').value;
  const pos = $('search-pos').value;
  const q = $('search-q').value.trim();
  if (pat && !like) qs.set('pattern', pat);
  if (rhyme) qs.set('rhyme', rhyme);
  if (like) qs.set('like', like);
  if (syl) qs.set('syllables', syl);
  if (pos && pos !== 'all') qs.set('pos', pos);
  if (q) qs.set('q', q);
  if ($('search-common').checked) qs.set('commonOnly', '1');
  if ($('search-slant').checked) qs.set('slant', '1');
  if ($('search-substring').checked) qs.set('substring', '1');
  qs.set('limit', '72');

  const res = await fetch(`/api/search?${qs.toString()}`);
  const data = await res.json();

  $('search-count-badge').textContent = `${data.totalMatched.toLocaleString()} match${data.totalMatched === 1 ? '' : 'es'}`;

  // Meta bar
  const metaParts = [];
  if (data.likeMeta) {
    metaParts.push(`Extracted from <strong>"${esc(data.likeMeta.phrase)}"</strong> &rarr; <span class="mono">${esc(data.likeMeta.marks)}</span> (${esc(data.likeMeta.daDum)})`);
  } else if (data.query.pattern) {
    const footName = data.exactFeet.length ? ` (${data.exactFeet.map((f) => f.name).join(' / ')})` : '';
    metaParts.push(`Pattern <strong class="mono">${esc(data.patternMarks)}</strong>${esc(footName)} &middot; ${esc(data.patternDaDum)}`);
  }
  if (data.rhymeMeta) {
    metaParts.push(`Rhyming with <strong>${esc(data.rhymeMeta.word)}</strong> <span class="mono">/${esc(data.rhymeMeta.rhymeKey)}/</span>`);
  }
  if (!metaParts.length) {
    metaParts.push('Showing CMUdict entries matching your active filters.');
  }
  $('search-meta-bar').innerHTML = `
    <div>${metaParts.join(' &nbsp;&middot;&nbsp; ')}</div>
    <span class="card-hint">Showing top ${data.results.length} of ${data.totalMatched.toLocaleString()}</span>
  `;

  if (!data.results.length) {
    $('search-results').innerHTML = `<p class="card-hint">No matches found. Try unchecking "Common / poetic words first" to search all 125,938 CMUdict words, or enable slant rhymes.</p>`;
    return;
  }

  $('search-results').innerHTML = data.results
    .map(
      (r) => `
      <div class="word-card">
        <div class="word-card-top">
          <span class="word-card-name">${esc(r.word)}</span>
          <span class="pill pill-accent mono">${esc(r.marks)}</span>
        </div>
        <div class="mono card-hint">${esc(r.arpabet)}</div>
        <div class="inline-controls">
          <span class="pill">${r.syllablesCount} syl</span>
          ${r.rhymeType ? `<span class="pill ${r.rhymeType === 'perfect' ? 'pill-ok' : 'pill-warn'}">${esc(r.rhymeType)} rhyme</span>` : ''}
          ${r.isHeteronym ? `<span class="pill pill-sec">heteronym</span>` : ''}
          <span class="card-hint">${esc(r.posTags.slice(0, 2).join(', '))}</span>
        </div>
        <div class="word-card-actions">
          <button class="btn btn-ghost" data-scan-word="${esc(r.word)}">Scan</button>
          <button class="btn btn-accent" data-append-word="${esc(r.word)}">+ Append to Line</button>
        </div>
      </div>
    `
    )
    .join('');

  $('search-results').querySelectorAll('[data-scan-word]').forEach((b) => {
    b.addEventListener('click', () => {
      switchTab('editor');
      $('poem-input').value = b.dataset.scanWord;
      state.manualStress = {};
      state.variantChoice = {};
      state.manualCaesura = [];
      state.activeLineIdx = 0;
      lockTargetMeter('auto');
    });
  });
  $('search-results').querySelectorAll('[data-append-word]').forEach((b) => {
    b.addEventListener('click', () => {
      switchTab('editor');
      appendToActiveLine(b.dataset.appendWord);
    });
  });
}

function scheduleSearch(delay = 160) {
  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(runSearch, delay);
}

// ============================================================================
// RENDER — VIEW 3: METER ATLAS & BLUEPRINT MATRIX
// ============================================================================
function renderMatrix() {
  if (!state.atlas) return;
  const rows = ['iamb', 'trochee', 'anapest', 'dactyl', 'amphibrach', 'spondee', 'cretic', 'choriamb'];
  const famous = new Set(['iamb:4', 'iamb:5', 'iamb:6', 'trochee:4', 'trochee:8', 'anapest:3', 'anapest:4', 'dactyl:2', 'dactyl:6']);

  $('matrix-body').innerHTML = rows
    .map((fId) => {
      const f = state.atlas.feet.find((x) => x.id === fId);
      return `
        <tr>
          <td>
            <strong>${esc(f.adj)}</strong>
            <div class="mono" style="color:var(--accent);font-size:12px">${esc(patToMarks(f.pattern))}</div>
          </td>
          ${state.atlas.lineLengths
            .map((len) => {
              const total = f.syllables * len.n;
              const key = `${fId}:${len.n}`;
              const isAct = state.matrixFoot === fId && state.matrixLen === len.n;
              return `
                <td>
                  <button class="matrix-cell ${isAct ? 'is-active' : ''}" data-matrix="${esc(key)}">
                    <span class="mono" style="font-weight:700">${total}</span>
                    <span style="font-size:11px;color:var(--muted)">${famous.has(key) ? '&#9733;' : 'syl'}</span>
                  </button>
                </td>
              `;
            })
            .join('')}
        </tr>
      `;
    })
    .join('');

  $('matrix-body').querySelectorAll('[data-matrix]').forEach((b) => {
    b.addEventListener('click', () => {
      const [fId, n] = b.dataset.matrix.split(':');
      state.matrixFoot = fId;
      state.matrixLen = Number(n);
      renderMatrix();
    });
  });

  renderMatrixPreview();
}

function renderMatrixPreview() {
  const f = state.atlas.feet.find((x) => x.id === state.matrixFoot);
  const len = state.atlas.lineLengths[state.matrixLen - 1];
  const fullPat = f.pattern.repeat(len.n);
  const key = `${f.id}:${len.n}`;

  $('matrix-preview').innerHTML = `
    <div class="card-head" style="align-items:center">
      <div>
        <strong style="font-size:15px">${esc(f.adj)} ${esc(len.name)}</strong>
        <span class="card-hint mono" style="margin-left:8px">${len.n} feet &middot; ${fullPat.length} syllables</span>
      </div>
      <div class="inline-controls">
        <button class="btn btn-accent" id="matrix-hear-btn">&#9654; Hear Pattern</button>
        <button class="btn btn-primary" id="matrix-lock-btn">Lock in Scansion Editor</button>
      </div>
    </div>
    <div class="mono" style="font-size:15px;color:var(--accent);overflow-x:auto;white-space:nowrap">${esc(patToMarks(fullPat, f.syllables))}</div>
    <p class="card-hint" style="margin:0">${esc(f.feel)}</p>
  `;

  $('matrix-hear-btn').addEventListener('click', () => playPattern(fullPat));
  $('matrix-lock-btn').addEventListener('click', () => {
    switchTab('editor');
    lockTargetMeter(key);
  });
}

function renderAtlasCards() {
  if (!state.atlas) return;
  const list = state.atlasFilter === 'all'
    ? state.atlas.feet
    : state.atlas.feet.filter((f) => f.syllables === Number(state.atlasFilter));

  $('atlas-grid').innerHTML = list
    .map((f) => {
      const bars = f.pattern
        .split('')
        .map((b) => `<span class="wave-bar" style="height:${b === '1' ? '20px' : '7px'};background:${b === '1' ? 'var(--accent)' : 'var(--border-strong)'}"></span>`)
        .join('');
      return `
        <article class="foot-card">
          <div style="display:flex;flex-direction:column;gap:8px">
            <div class="card-head" style="align-items:center">
              <div>
                <h3 class="card-title">${esc(f.name)}</h3>
                <div class="mono" style="color:var(--accent);font-size:12.5px">${esc(patToMarks(f.pattern))} &middot; ${esc(f.mnemonic)}</div>
              </div>
              <div class="wave-box" title="Stress contour">${bars}</div>
            </div>
            <p class="card-hint" style="margin:0">${esc(f.feel)}</p>
            <div class="chip-wrap">
              ${f.examples.map((ex) => `<span class="pill mono">${esc(ex)}</span>`).join('')}
            </div>
            <blockquote class="foot-quote">&ldquo;${esc(f.line)}&rdquo; &mdash; ${esc(f.author)}</blockquote>
          </div>
          <div class="toolbar" style="padding-top:8px;border-top:1px solid var(--border)">
            <button class="btn btn-accent" data-play-foot="${esc(f.pattern.repeat(3))}">&#9654; Hear &times;3</button>
            <div class="inline-controls">
              <button class="btn btn-ghost" data-find-foot="${esc(f.pattern)}">Find in 126k</button>
              <button class="btn btn-ghost" data-scan-foot="${esc(f.line)}">Scan &rarr;</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  $('atlas-grid').querySelectorAll('[data-play-foot]').forEach((b) => {
    b.addEventListener('click', () => playPattern(b.dataset.playFoot));
  });
  $('atlas-grid').querySelectorAll('[data-find-foot]').forEach((b) => {
    b.addEventListener('click', () => {
      switchTab('search');
      $('search-pattern').value = b.dataset.findFoot;
      $('search-like').value = '';
      runSearch();
    });
  });
  $('atlas-grid').querySelectorAll('[data-scan-foot]').forEach((b) => {
    b.addEventListener('click', () => {
      switchTab('editor');
      $('poem-input').value = b.dataset.scanFoot;
      state.manualStress = {};
      state.variantChoice = {};
      state.manualCaesura = [];
      state.activeLineIdx = 0;
      lockTargetMeter('auto');
    });
  });
}

// ============================================================================
// NAVIGATION & EVENT WIRING
// ============================================================================
function switchTab(tab) {
  stopPlayback();
  state.activeTab = tab;
  document.querySelectorAll('.tab').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  ['editor', 'search', 'atlas'].forEach((name) => {
    $(`view-${name}`).classList.toggle('hidden', name !== tab);
  });
  if (tab === 'search') runSearch();
}

function wireEvents() {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  $('preset-select').addEventListener('change', (e) => {
    if (e.target.value) loadPreset(e.target.value);
  });

  $('clear-btn').addEventListener('click', () => {
    stopPlayback();
    $('poem-input').value = '';
    $('preset-select').value = '';
    state.manualStress = {};
    state.variantChoice = {};
    state.manualCaesura = [];
    state.activeLineIdx = 0;
    runScan();
  });

  $('poem-input').addEventListener('input', () => {
    state.manualStress = {};
    state.variantChoice = {};
    scheduleScan(160);
  });

  $('target-meter').addEventListener('change', (e) => {
    state.targetMeter = e.target.value;
    runScan();
  });

  $('reset-overrides').addEventListener('click', () => {
    state.manualStress = {};
    state.variantChoice = {};
    state.manualCaesura = [];
    runScan();
  });

  $('bpm-slider').addEventListener('input', (e) => {
    $('bpm-val').textContent = e.target.value;
  });

  $('play-line-btn').addEventListener('click', () => {
    const active = state.scanResult?.lines?.[state.activeLineIdx];
    if (active) playScannedLines([active], 'play-line-btn');
  });

  $('play-all-btn').addEventListener('click', () => {
    const lines = state.scanResult?.lines || [];
    if (lines.length) playScannedLines(lines, 'play-all-btn');
  });

  $('completer-run-btn').addEventListener('click', runCompleter);
  $('completer-rhyme').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runCompleter();
  });

  // Search view bindings
  document.querySelectorAll('[data-add-beat]').forEach((b) => {
    b.addEventListener('click', () => {
      $('search-pattern').value += b.dataset.addBeat;
      $('search-like').value = '';
      scheduleSearch(60);
    });
  });
  $('search-bksp').addEventListener('click', () => {
    $('search-pattern').value = $('search-pattern').value.slice(0, -1);
    scheduleSearch(60);
  });
  $('search-clear-pat').addEventListener('click', () => {
    $('search-pattern').value = '';
    $('search-like').value = '';
    $('search-rhyme').value = '';
    $('search-q').value = '';
    scheduleSearch(60);
  });
  $('search-play-pat').addEventListener('click', () => {
    const clean = $('search-pattern').value.replace(/[^012]/g, '');
    playPattern(clean);
  });
  ['search-pattern', 'search-rhyme', 'search-like', 'search-q'].forEach((id) => {
    $(id).addEventListener('input', () => scheduleSearch(180));
  });
  ['search-syllables', 'search-pos', 'search-common', 'search-slant', 'search-substring'].forEach((id) => {
    $(id).addEventListener('change', () => runSearch());
  });

  // Atlas filters
  $('atlas-filters').querySelectorAll('[data-atlas-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.atlasFilter = btn.dataset.atlasFilter;
      $('atlas-filters').querySelectorAll('[data-atlas-filter]').forEach((b) => {
        b.className = b === btn ? 'btn btn-accent' : 'btn btn-ghost';
      });
      renderAtlasCards();
    });
  });
}

// Boot
initTheme();
wireEvents();
fetchAtlas();
