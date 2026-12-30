/**
 * Full-stack prosody & scansion analysis engine:
 * - Multi-line scansion with manual stress overrides, variant selection, and caesura (||) markers
 * - Detection of poetic licenses: feminine endings, catalexis, acephalous/headless lines,
 *   elision/synaloepha, initial trochaic inversion, and pyrrhic-spondee (Ionic) pairs
 * - Scoring against all 15 classical feet x Monometer–Octameter + short-phrase slot fit
 * - ARPABET rhyme-scheme analysis (strict & slant) + whole-poem Form Validators:
 *   Shakespearean Sonnet, Petrarchan Sonnet, Spenserian Sonnet, Blank Verse,
 *   Ballad/Common Meter, Limerick, Villanelle, Spenserian Stanza, Heroic Couplets
 * - Reverse Metrical & Rhyme Search across all ~126k CMUdict headwords
 * - "Complete This Line" solver for any target meter + optional target rhyme
 */
import { FEET, FEET_BY_ID, LINE_LENGTHS, patToMarks, patToDaDum } from './meters.mjs';
import { getCmuIndex, resolveWord, inferPosTags, FUNCTION_WORDS } from './cmu.mjs';

// ============================================================================
// 1. LINE TOKENIZATION, CAESURA & POETIC LICENSE DETECTION
// ============================================================================

function tokenizeLine(rawText, lineIdx, options = {}) {
  const manualStress = options.manualStress || {};
  const variantChoice = options.variantChoice || {};
  const manualCaesura = new Set(options.manualCaesura || []);

  // Split words while keeping punctuation tokens/attachments
  const rawTokens = rawText.trim().split(/\s+/).filter(Boolean);
  const words = [];
  const syllables = [];
  const autoCaesuraAfter = new Set(); // syllable global indices with punctuation pause after them
  const elisions = [];

  let prevClean = '';
  let prevWordObj = null;

  rawTokens.forEach((raw, wIdx) => {
    // Support explicit user-typed "||" caesura marker inside text
    if (raw === '||' || raw === '—' || raw === '--') {
      if (syllables.length > 0) {
        autoCaesuraAfter.add(syllables.length - 1);
      }
      return;
    }

    const match = raw.match(/^([^a-zA-Z']*)([a-zA-Z']+(?:-[a-zA-Z']+)*)([^a-zA-Z']*)$/);
    if (!match) return;
    const [, leadPunct, coreWord, trailPunct] = match;
    const info = resolveWord(coreWord, prevClean);

    const vKey = `${lineIdx}:${wIdx}`;
    const hasManualVariant = vKey in variantChoice;
    const vIdx = hasManualVariant
      ? Number(variantChoice[vKey]) % info.variants.length
      : info.recommendedVariant;
    const chosen = info.variants[vIdx] || info.variants[0];

    // Detect synaloepha / vowel elision across word boundary (e.g. "the Assyrian", "to a", "many a")
    if (prevWordObj && prevWordObj.endsWithVowel && chosen.startsWithVowel) {
      const prevFinalStress = syllables[syllables.length - 1]?.stress ?? 1;
      const currFirstStress = chosen.stressArray[0] ?? 1;
      if (prevFinalStress === 0 && currFirstStress === 0) {
        elisions.push({
          type: 'synaloepha',
          label: `Synaloepha / elision ("${prevWordObj.word} ${coreWord}")`,
          syllableIndex: syllables.length - 1,
        });
      }
    }
    // Detect internal poetic syncope / contraction (o'er, e'er, 'tis, ow'st, wander'st, heav'n)
    if (/^(o'er|e'er|ne'er|'tis|'twas|heav'n|ev'ry|flow'r|th'|.+?'st)$/i.test(coreWord)) {
      elisions.push({
        type: 'elision',
        label: `Poetic elision ("${coreWord}")`,
        syllableIndex: syllables.length,
      });
    }

    const wordStartSylIdx = syllables.length;
    const wordSyls = [];

    chosen.syllables.forEach((sylText, sIdx) => {
      const globalIdx = syllables.length;
      const mKey = `${lineIdx}:${globalIdx}`;
      const isOverridden = mKey in manualStress;
      const stress = isOverridden ? Number(manualStress[mKey]) : (chosen.stressArray[sIdx] ?? 0);

      const sylObj = {
        text:
          (sIdx === 0 ? leadPunct : '') +
          sylText +
          (sIdx === chosen.syllables.length - 1 ? trailPunct : ''),
        rawSyl: sylText,
        stress,
        baseStress: chosen.stressArray[sIdx] ?? 0,
        isOverridden,
        wordIndex: wIdx,
        sylIndex: sIdx,
        wordSylCount: chosen.syllables.length,
        isFunc: info.isFunc && chosen.syllables.length === 1,
        source: info.source,
        globalIdx,
      };
      wordSyls.push(sylObj);
      syllables.push(sylObj);
    });

    // Detect internal punctuation caesura (medial pause not at end of line)
    const isLastToken = wIdx === rawTokens.length - 1;
    if (!isLastToken && /[,;:!?—.\u2014]/.test(trailPunct)) {
      autoCaesuraAfter.add(syllables.length - 1);
    }

    const wordRecord = {
      word: coreWord,
      clean: info.clean,
      wIdx,
      startSylIdx: wordStartSylIdx,
      syllableCount: wordSyls.length,
      arpabet: chosen.arpabet,
      stress: chosen.stress,
      rhymeKey: chosen.rhymeKey,
      assonanceKey: chosen.assonanceKey,
      finalRhymeKey: chosen.finalRhymeKey || '',
      posTag: chosen.posTag,
      isHeteronym: info.isHeteronym,
      disambiguationNote: info.disambiguationNote,
      source: info.source,
      variantIndex: vIdx,
      variants: info.variants.map((v, idx) => ({
        index: idx,
        arpabet: v.arpabet,
        stress: v.stress,
        posTag: v.posTag,
        syllables: v.syllables,
      })),
      startsWithVowel: chosen.startsWithVowel,
      endsWithVowel: chosen.endsWithVowel,
    };

    words.push(wordRecord);
    prevClean = info.clean;
    prevWordObj = wordRecord;
  });

  // Merge automatic + manual caesura positions (exclude final syllable)
  const caesuraAfter = new Set();
  for (const idx of autoCaesuraAfter) {
    if (idx < syllables.length - 1) caesuraAfter.add(idx);
  }
  for (const key of manualCaesura) {
    const [lStr, sStr] = String(key).split(':');
    if (Number(lStr) === lineIdx) {
      const sIdx = Number(sStr);
      if (sIdx >= 0 && sIdx < syllables.length - 1) {
        if (caesuraAfter.has(sIdx)) caesuraAfter.delete(sIdx); // allow toggling off an auto caesura
        else caesuraAfter.add(sIdx);
      }
    }
  }

  const endWord = words.length ? words[words.length - 1] : null;

  return {
    lineIdx,
    text: rawText,
    words,
    syllables,
    syllableCount: syllables.length,
    caesuraAfter: Array.from(caesuraAfter).sort((a, b) => a - b),
    elisions,
    endWord: endWord
      ? {
          word: endWord.clean,
          arpabet: endWord.arpabet,
          rhymeKey: endWord.rhymeKey,
          assonanceKey: endWord.assonanceKey,
          finalRhymeKey: endWord.finalRhymeKey || '',
        }
      : null,
  };
}

// ============================================================================
// 2. METER SCORING & POETIC LICENSE DETECTION
// ============================================================================

function scoreSyllable(syl, expectedBit) {
  if (syl.stress === expectedBit) return 1.0;
  if (syl.stress === 2) return 0.88;
  if (syl.isFunc && expectedBit === 1 && syl.stress === 0) return 0.8;
  if (syl.wordSylCount === 1 && expectedBit === 0 && syl.stress === 1) return 0.66;
  return 0.12;
}

export function evaluateLineAgainstMeter(line, foot, count) {
  const syllables = line.syllables;
  const n = syllables.length;
  if (n === 0) return null;

  const basePat = foot.pattern.repeat(count);
  const variants = [{ pat: basePat, license: null, penalty: 0, offset: 0 }];

  // Feminine ending (+u)
  if ((foot.id === 'iamb' || foot.id === 'anapest') && count >= 2) {
    variants.push({
      pat: basePat + '0',
      license: { type: 'feminine_ending', label: 'Feminine ending (+u)' },
      penalty: 0.018,
      offset: 0,
    });
  }
  // Catalectic endings (-u / -uu)
  if (foot.id === 'trochee' && count >= 2) {
    variants.push({
      pat: basePat.slice(0, -1),
      license: { type: 'catalexis', label: 'Catalectic (-u)' },
      penalty: 0.018,
      offset: 0,
    });
  }
  if (foot.id === 'dactyl' && count >= 2) {
    variants.push({
      pat: basePat.slice(0, -1),
      license: { type: 'catalexis', label: 'Catalectic (-u)' },
      penalty: 0.018,
      offset: 0,
    });
    variants.push({
      pat: basePat.slice(0, -2),
      license: { type: 'catalexis', label: 'Brachycatalectic (-uu)' },
      penalty: 0.028,
      offset: 0,
    });
  }
  // Acephalous / headless rising meters
  if ((foot.id === 'iamb' || foot.id === 'anapest') && count >= 3) {
    variants.push({
      pat: basePat.slice(1),
      license: { type: 'acephalous', label: 'Acephalous (headless)' },
      penalty: 0.045,
      offset: -1,
    });
  }
  // Elision / Synaloepha tolerance: if line has vowel-hiatus synaloepha and is 1 syllable longer than exact meter
  if (line.elisions && line.elisions.some((e) => e.type === 'synaloepha') && n === basePat.length + 1) {
    const elIdx = line.elisions.find((e) => e.type === 'synaloepha').syllableIndex;
    const expanded = basePat.slice(0, elIdx) + '0' + basePat.slice(elIdx);
    variants.push({
      pat: expanded,
      license: { type: 'elision', label: 'Synaloepha elision (-1 beat)' },
      penalty: 0.02,
      offset: 0,
    });
  }

  let best = null;

  for (const v of variants) {
    const targetLen = v.pat.length;
    const lenDiff = Math.abs(n - targetLen);
    if (lenDiff > Math.max(2, foot.syllables)) continue;

    const minLen = Math.min(n, targetLen);
    const licenses = [];
    if (v.license) licenses.push(v.license);

    // Detect Initial Trochaic Inversion in iambic verse (Foot 1 = / u)
    let hasInitialInversion = false;
    if (foot.id === 'iamb' && count >= 3 && n >= 4 && v.offset === 0) {
      if (
        syllables[0].stress === 1 &&
        syllables[1].stress === 0 &&
        syllables[2].stress === 0 &&
        syllables[3].stress === 1
      ) {
        hasInitialInversion = true;
        licenses.push({ type: 'trochaic_inversion', label: 'Initial trochaic inversion (Foot 1)' });
      }
    }

    // Detect Pyrrhic-Spondee Pair (Ionic double-foot substitution: u u | / /) in iambic verse
    const ionicIndices = new Set();
    if (foot.id === 'iamb' && count >= 4 && n >= 6 && v.offset === 0) {
      for (let f = 0; f < count - 1; f++) {
        const a = f * 2;
        if (a + 3 >= minLen) break;
        const s0 = syllables[a].stress;
        const s1 = syllables[a + 1].stress;
        const s2 = syllables[a + 2].stress;
        const s3 = syllables[a + 3].stress;
        if (s0 === 0 && s1 === 0 && s2 === 1 && s3 === 1) {
          ionicIndices.add(a);
          ionicIndices.add(a + 1);
          ionicIndices.add(a + 2);
          ionicIndices.add(a + 3);
          licenses.push({
            type: 'pyrrhic_spondee',
            label: `Pyrrhic–Spondee pair (Feet ${f + 1}–${f + 2})`,
          });
          f++; // skip paired foot
        }
      }
    }

    // Include any line-level elisions/synaloephas in license list
    if (line.elisions && line.elisions.length > 0) {
      for (const el of line.elisions) {
        if (!licenses.some((l) => l.label === el.label)) {
          licenses.push({ type: el.type, label: el.label });
        }
      }
    }

    let total = 0;
    const clashes = [];
    for (let i = 0; i < minLen; i++) {
      let exp = Number(v.pat[i]);
      if (hasInitialInversion && (i === 0 || i === 1)) {
        exp = i === 0 ? 1 : 0;
      }
      if (ionicIndices.has(i)) {
        // Pyrrhic-Spondee pair is a classic accepted metrical substitution
        total += 0.94;
        continue;
      }
      const sc = scoreSyllable(syllables[i], exp);
      total += sc;
      if (sc < 0.5) clashes.push(i);
    }

    const denom = Math.max(n, targetLen);
    let score = total / denom - v.penalty - lenDiff * 0.14;
    if (foot.common) score += 0.025;
    score = Math.max(0, Math.min(1, score));

    const candidate = {
      footId: foot.id,
      footName: foot.name,
      footAdj: foot.adj,
      footSize: foot.syllables,
      count,
      lengthName: LINE_LENGTHS[count - 1].name,
      meterName: `${foot.adj} ${LINE_LENGTHS[count - 1].name}`,
      key: `${foot.id}:${count}`,
      expectedPattern: v.pat,
      expectedMarks: patToMarks(v.pat, foot.syllables),
      score,
      percent: Math.round(score * 100),
      clashes,
      licenses,
      lenDiff,
      targetLen,
    };

    if (!best || candidate.score > best.score) best = candidate;
  }

  return best;
}

export function rankMetersForLine(line) {
  if (!line.syllables.length) return [];
  const results = [];
  const candidateFeet = FEET.filter((f) => f.id !== 'pyrrhic' && f.id !== 'tribrach');
  for (const foot of candidateFeet) {
    for (const lenObj of LINE_LENGTHS) {
      const res = evaluateLineAgainstMeter(line, foot, lenObj.n);
      if (res) results.push(res);
    }
  }
  results.sort((a, b) => b.score - a.score || a.lenDiff - b.lenDiff);
  return results;
}

export function findFootAndSlotMatches(syllables) {
  const pat = syllables.map((s) => (s.stress === 1 ? '1' : s.stress === 2 ? '1' : '0')).join('');
  const patStrict = syllables.map((s) => (s.stress === 1 ? '1' : '0')).join('');
  const exactFeet = FEET.filter((f) => f.pattern === pat || f.pattern === patStrict).map((f) => ({
    id: f.id,
    name: f.name,
    pattern: f.pattern,
    marks: patToMarks(f.pattern),
    mnemonic: f.mnemonic,
    feel: f.feel,
  }));

  const majorMeters = [
    { name: 'Iambic Pentameter', key: 'iamb:5', pat: '0101010101', footLen: 2 },
    { name: 'Trochaic Tetrameter', key: 'trochee:4', pat: '10101010', footLen: 2 },
    { name: 'Anapestic Tetrameter', key: 'anapest:4', pat: '001001001001', footLen: 3 },
    { name: 'Dactylic Hexameter', key: 'dactyl:6', pat: '100100100100100100', footLen: 3 },
    { name: 'Amphibrachic Tetrameter', key: 'amphibrach:4', pat: '010010010010', footLen: 3 },
  ];

  const slots = [];
  if (pat.length >= 2 && pat.length <= 7) {
    for (const m of majorMeters) {
      let idx = m.pat.indexOf(pat);
      let usedLen = pat.length;
      if (idx === -1 && patStrict !== pat) {
        idx = m.pat.indexOf(patStrict);
        usedLen = patStrict.length;
      }
      if (idx !== -1) {
        slots.push({
          meterName: m.name,
          key: m.key,
          startIndex: idx,
          length: usedLen,
          fullPat: m.pat,
          footLen: m.footLen,
          footStart: Math.floor(idx / m.footLen) + 1,
        });
      }
    }
  }

  return { pattern: patStrict, exactFeet, slots };
}

// ============================================================================
// 3. RHYME-SCHEME ANALYSIS & WHOLE-POEM FORM VALIDATORS
// ============================================================================

export function analyzeRhymeScheme(lines) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const rhymeMap = new Map();       // strict rhymeKey -> letter
  const assonanceMap = new Map();   // assonanceKey -> letter (for slant fallback)
  const finalSylMap = new Map();    // finalRhymeKey -> letter (for unstressed-ending rhymes like me/immortality)
  let nextLetter = 0;

  const strictScheme = [];
  const slantScheme = [];
  const details = [];

  for (const line of lines) {
    const ew = line.endWord;
    if (!ew || !ew.rhymeKey) {
      strictScheme.push('-');
      slantScheme.push('-');
      details.push({ word: '', strict: '-', slant: '-', isSlant: false, rhymeKey: '' });
      continue;
    }

    let strictLetter = rhymeMap.get(ew.rhymeKey);
    let isSlant = false;
    let slantLetter = strictLetter;

    if (!strictLetter) {
      strictLetter = letters[nextLetter % letters.length];
      rhymeMap.set(ew.rhymeKey, strictLetter);
      nextLetter++;

      // Check slant rhyme via assonance key or matching final syllable (e.g. me / immortality)
      if (ew.assonanceKey && assonanceMap.has(ew.assonanceKey)) {
        slantLetter = assonanceMap.get(ew.assonanceKey);
        isSlant = true;
      } else if (ew.finalRhymeKey && finalSylMap.has(ew.finalRhymeKey)) {
        slantLetter = finalSylMap.get(ew.finalRhymeKey);
        isSlant = true;
      } else {
        slantLetter = strictLetter;
        if (ew.assonanceKey) assonanceMap.set(ew.assonanceKey, strictLetter);
        if (ew.finalRhymeKey) finalSylMap.set(ew.finalRhymeKey, strictLetter);
      }
    }

    strictScheme.push(strictLetter);
    slantScheme.push(slantLetter);
    details.push({
      word: ew.word,
      strict: strictLetter,
      slant: slantLetter,
      isSlant,
      rhymeKey: ew.rhymeKey,
    });
  }

  // Format with stanza-like 4-char grouping for display if >= 8 lines
  const compactStrict = strictScheme.join('');
  const compactSlant = slantScheme.join('');
  const rhymedCount = strictScheme.filter((ch, i) => ch !== '-' && strictScheme.indexOf(ch) !== i).length;
  const slantRhymedCount = slantScheme.filter((ch, i) => ch !== '-' && slantScheme.indexOf(ch) !== i).length;

  return {
    strict: compactStrict,
    slant: compactSlant,
    details,
    isRhymed: rhymedCount >= 2 || slantRhymedCount >= 2,
    strictGroups: rhymeMap.size,
  };
}

/**
 * Checks whether an observed rhyme scheme matches a template like "ABABCDCDEFEFGG".
 * Allows two template letters to coincide only if distinct letters map distinctly
 * (or reports exact compliance ratio).
 */
function matchRhymeTemplate(observed, template) {
  if (observed.length !== template.length) return { ratio: 0, matched: 0, total: template.length };
  // For every pair (i, j) where template[i] === template[j], observed[i] should === observed[j]
  const groups = new Map();
  for (let i = 0; i < template.length; i++) {
    const t = template[i];
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t).push(i);
  }
  let matched = 0;
  let total = 0;
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    // Pick modal observed letter in this template group
    const freq = new Map();
    for (const idx of indices) {
      const ch = observed[idx];
      if (ch && ch !== '-') freq.set(ch, (freq.get(ch) || 0) + 1);
    }
    const maxCount = Math.max(0, ...freq.values());
    matched += maxCount;
    total += indices.length;
  }
  return { ratio: total ? matched / total : 1, matched, total };
}

function avgMeterScore(lines, footId, count) {
  const foot = FEET_BY_ID[footId];
  if (!lines.length || !foot) return 0;
  let sum = 0;
  for (const l of lines) {
    const ev = evaluateLineAgainstMeter(l, foot, count);
    sum += ev ? ev.score : 0;
  }
  return sum / lines.length;
}

export function validatePoeticForms(lines, rhyme) {
  const n = lines.length;
  if (n < 2) return [];

  const forms = [];
  const ipAvg = avgMeterScore(lines, 'iamb', 5);

  // 1. Shakespearean Sonnet (14 lines, iambic pentameter, ABABCDCDEFEFGG)
  if (n >= 10 && n <= 16) {
    const rStrict = matchRhymeTemplate(rhyme.strict, 'ABABCDCDEFEFGG');
    const rSlant = matchRhymeTemplate(rhyme.slant, 'ABABCDCDEFEFGG');
    const rBest = rSlant.ratio > rStrict.ratio ? rSlant : rStrict;
    const lineCheck = n === 14;
    const meterCheck = ipAvg >= 0.78;
    const rhymeCheck = rBest.ratio >= 0.85;
    const score = Math.round(((lineCheck ? 0.3 : 0.1) + ipAvg * 0.35 + rBest.ratio * 0.35) * 100);
    forms.push({
      id: 'shakespearean-sonnet',
      name: 'Shakespearean Sonnet',
      score,
      passed: lineCheck && meterCheck && rhymeCheck,
      summary: '14 lines · Iambic Pentameter · ABAB CDCD EFEF GG',
      checks: [
        { label: 'Line count (14)', passed: lineCheck, detail: `${n} lines` },
        { label: 'Iambic Pentameter', passed: meterCheck, detail: `${Math.round(ipAvg * 100)}% avg match` },
        { label: 'Rhyme ABAB CDCD EFEF GG', passed: rhymeCheck, detail: `${rhyme.slant} (${Math.round(rBest.ratio * 100)}%)` },
      ],
    });

    // 2. Petrarchan Sonnet (14 lines, IP, ABBAABBA + CDECDE / CDCDCD / CDCCDC)
    const petTemplates = ['ABBAABBACDECDE', 'ABBAABBACDCDCD', 'ABBAABBACDCCDC', 'ABBAABBACDEDCE'];
    let bestPet = { ratio: 0, tpl: petTemplates[0] };
    for (const tpl of petTemplates) {
      const s1 = matchRhymeTemplate(rhyme.strict, tpl);
      const s2 = matchRhymeTemplate(rhyme.slant, tpl);
      const best = s2.ratio > s1.ratio ? s2 : s1;
      if (best.ratio > bestPet.ratio) bestPet = { ratio: best.ratio, tpl };
    }
    const petScore = Math.round(((lineCheck ? 0.3 : 0.1) + ipAvg * 0.35 + bestPet.ratio * 0.35) * 100);
    forms.push({
      id: 'petrarchan-sonnet',
      name: 'Petrarchan Sonnet',
      score: petScore,
      passed: lineCheck && meterCheck && bestPet.ratio >= 0.85,
      summary: '14 lines · Iambic Pentameter · ABBAABBA + CDECDE/CDCDCD',
      checks: [
        { label: 'Line count (14)', passed: lineCheck, detail: `${n} lines` },
        { label: 'Iambic Pentameter', passed: meterCheck, detail: `${Math.round(ipAvg * 100)}% avg match` },
        { label: `Rhyme ${bestPet.tpl.slice(0, 8)} ${bestPet.tpl.slice(8)}`, passed: bestPet.ratio >= 0.85, detail: `${rhyme.slant} (${Math.round(bestPet.ratio * 100)}%)` },
      ],
    });
  }

  // 3. Spenserian Stanza (9 lines: 8x IP + 1x Alexandrine, ABABBCBCC)
  if (n >= 7 && n <= 11) {
    const lineCheck = n === 9;
    const first8 = lines.slice(0, Math.min(8, n));
    const ip8 = avgMeterScore(first8, 'iamb', 5);
    const hex9 = n >= 9 ? (evaluateLineAgainstMeter(lines[8], FEET_BY_ID.iamb, 6)?.score || 0) : 0;
    const rSpen = Math.max(
      matchRhymeTemplate(rhyme.strict, 'ABABBCBCC').ratio,
      matchRhymeTemplate(rhyme.slant, 'ABABBCBCC').ratio
    );
    const score = Math.round(((lineCheck ? 0.25 : 0.1) + ip8 * 0.25 + hex9 * 0.2 + rSpen * 0.3) * 100);
    forms.push({
      id: 'spenserian-stanza',
      name: 'Spenserian Stanza',
      score,
      passed: lineCheck && ip8 >= 0.78 && hex9 >= 0.75 && rSpen >= 0.85,
      summary: '9 lines · 8× Iambic Pentameter + 1× Alexandrine · ABABBCBCC',
      checks: [
        { label: 'Line count (9)', passed: lineCheck, detail: `${n} lines` },
        { label: 'Lines 1–8 Iambic Pentameter', passed: ip8 >= 0.78, detail: `${Math.round(ip8 * 100)}%` },
        { label: 'Line 9 Alexandrine (Iambic Hexameter)', passed: hex9 >= 0.75, detail: `${Math.round(hex9 * 100)}%` },
        { label: 'Rhyme ABABBCBCC', passed: rSpen >= 0.85, detail: `${rhyme.slant} (${Math.round(rSpen * 100)}%)` },
      ],
    });
  }

  // 4. Limerick (5 lines: Anapestic 3-3-2-2-3, AABBA)
  if (n >= 4 && n <= 6) {
    const lineCheck = n === 5;
    const expectedFeet = [3, 3, 2, 2, 3];
    let meterSum = 0;
    for (let i = 0; i < Math.min(n, 5); i++) {
      const aScore = evaluateLineAgainstMeter(lines[i], FEET_BY_ID.anapest, expectedFeet[i])?.score || 0;
      const amScore = evaluateLineAgainstMeter(lines[i], FEET_BY_ID.amphibrach, expectedFeet[i])?.score || 0;
      meterSum += Math.max(aScore, amScore);
    }
    const meterAvg = meterSum / Math.min(n, 5);
    const rLim = Math.max(
      matchRhymeTemplate(rhyme.strict, 'AABBA').ratio,
      matchRhymeTemplate(rhyme.slant, 'AABBA').ratio
    );
    const score = Math.round(((lineCheck ? 0.25 : 0.1) + meterAvg * 0.35 + rLim * 0.4) * 100);
    forms.push({
      id: 'limerick',
      name: 'Limerick',
      score,
      passed: lineCheck && meterAvg >= 0.72 && rLim >= 0.9,
      summary: '5 lines · Anapestic 3-3-2-2-3 · AABBA',
      checks: [
        { label: 'Line count (5)', passed: lineCheck, detail: `${n} lines` },
        { label: 'Anapestic 3-3-2-2-3 meter', passed: meterAvg >= 0.72, detail: `${Math.round(meterAvg * 100)}%` },
        { label: 'Rhyme AABBA', passed: rLim >= 0.9, detail: `${rhyme.slant} (${Math.round(rLim * 100)}%)` },
      ],
    });
  }

  // 5. Ballad / Common Meter (4+ lines, alternating Iambic 4-3-4-3, ABCB or ABAB)
  if (n >= 4 && n % 2 === 0) {
    let altSum = 0;
    for (let i = 0; i < n; i++) {
      const targetFeet = i % 2 === 0 ? 4 : 3;
      altSum += evaluateLineAgainstMeter(lines[i], FEET_BY_ID.iamb, targetFeet)?.score || 0;
    }
    const altAvg = altSum / n;
    // Check quatrain rhyme (even lines rhyme: L2=L4, L6=L8...)
    let quatrainHits = 0;
    let quatrainTotal = 0;
    for (let q = 0; q + 3 < n; q += 4) {
      quatrainTotal++;
      if (rhyme.slant[q + 1] === rhyme.slant[q + 3] && rhyme.slant[q + 1] !== '-') quatrainHits++;
    }
    const qRatio = quatrainTotal ? quatrainHits / quatrainTotal : 0;
    const score = Math.round((altAvg * 0.6 + qRatio * 0.4) * 100);
    forms.push({
      id: 'ballad-common',
      name: 'Ballad / Common Meter',
      score,
      passed: altAvg >= 0.76 && qRatio >= 0.75,
      summary: 'Quatrains · Alternating Iambic 4-3-4-3 · ABCB or ABAB',
      checks: [
        { label: 'Alternating Iambic 4-3-4-3', passed: altAvg >= 0.76, detail: `${Math.round(altAvg * 100)}%` },
        { label: 'Even-line rhyme (ABCB / ABAB)', passed: qRatio >= 0.75, detail: `${rhyme.slant}` },
      ],
    });
  }

  // 6. Villanelle (19 lines, ABA ×5 + ABAA, refrains L1=L6=L12=L18 and L3=L9=L15=L19)
  if (n >= 15 && n <= 21) {
    const lineCheck = n === 19;
    const rVil = Math.max(
      matchRhymeTemplate(rhyme.strict, 'ABAABAABAABAABAABAA').ratio,
      matchRhymeTemplate(rhyme.slant, 'ABAABAABAABAABAABAA').ratio
    );
    const norm = (idx) => (lines[idx]?.text || '').toLowerCase().replace(/[^a-z\s]/g, '').trim();
    const refA = lineCheck && norm(0) === norm(5) && norm(0) === norm(11) && norm(0) === norm(17);
    const refB = lineCheck && norm(2) === norm(8) && norm(2) === norm(14) && norm(2) === norm(18);
    const refScore = (refA ? 0.5 : 0) + (refB ? 0.5 : 0);
    const score = Math.round(((lineCheck ? 0.25 : 0.05) + rVil * 0.4 + refScore * 0.35) * 100);
    forms.push({
      id: 'villanelle',
      name: 'Villanelle',
      score,
      passed: lineCheck && rVil >= 0.85 && refA && refB,
      summary: '19 lines · 5 tercets + quatrain · ABA…ABAA with twin refrains',
      checks: [
        { label: 'Line count (19)', passed: lineCheck, detail: `${n} lines` },
        { label: 'Rhyme ABA×5 + ABAA', passed: rVil >= 0.85, detail: `${Math.round(rVil * 100)}%` },
        { label: 'Refrain A1 (L1, L6, L12, L18)', passed: refA, detail: refA ? 'Matched' : 'Mismatch' },
        { label: 'Refrain A2 (L3, L9, L15, L19)', passed: refB, detail: refB ? 'Matched' : 'Mismatch' },
      ],
    });
  }

  // 7. Blank Verse (unrhymed iambic pentameter, >= 3 lines)
  if (n >= 3) {
    const unrhymedRatio = 1 - (n - rhyme.strictGroups) / Math.max(1, n - 1);
    const unrhymedPass = unrhymedRatio >= 0.72;
    const score = Math.round((ipAvg * 0.65 + unrhymedRatio * 0.35) * 100);
    forms.push({
      id: 'blank-verse',
      name: 'Blank Verse',
      score,
      passed: ipAvg >= 0.78 && unrhymedPass,
      summary: 'Unrhymed Iambic Pentameter',
      checks: [
        { label: 'Iambic Pentameter', passed: ipAvg >= 0.78, detail: `${Math.round(ipAvg * 100)}% avg` },
        { label: 'Unrhymed line endings', passed: unrhymedPass, detail: `${rhyme.strict}` },
      ],
    });
  }

  // 8. Heroic Couplets (even lines >= 2, rhyming AABBCC... iambic pentameter)
  if (n >= 2 && n % 2 === 0) {
    let pairHits = 0;
    const pairs = n / 2;
    for (let i = 0; i < n; i += 2) {
      if (rhyme.slant[i] === rhyme.slant[i + 1] && rhyme.slant[i] !== '-') pairHits++;
    }
    const pairRatio = pairHits / pairs;
    const score = Math.round((ipAvg * 0.55 + pairRatio * 0.45) * 100);
    forms.push({
      id: 'heroic-couplets',
      name: 'Heroic Couplets',
      score,
      passed: ipAvg >= 0.78 && pairRatio >= 0.85,
      summary: 'Rhyming Iambic Pentameter couplets (AA BB CC…)',
      checks: [
        { label: 'Iambic Pentameter', passed: ipAvg >= 0.78, detail: `${Math.round(ipAvg * 100)}% avg` },
        { label: 'Couplet rhymes (AA BB…)', passed: pairRatio >= 0.85, detail: `${pairHits}/${pairs} pairs rhymed` },
      ],
    });
  }

  forms.sort((a, b) => Number(b.passed) - Number(a.passed) || b.score - a.score);
  return forms;
}

// ============================================================================
// 4. FULL POEM SCANNER ENTRYPOINT
// ============================================================================

export function scanPoem(text, options = {}) {
  const targetMeter = options.targetMeter || 'auto';
  const rawLines = String(text || '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 60); // cap at 60 lines per request for responsiveness

  const scannedLines = rawLines.map((rawLine, idx) => {
    const line = tokenizeLine(rawLine, idx, options);
    const ranked = rankMetersForLine(line);

    let comparison = ranked[0] || null;
    if (targetMeter !== 'auto' && targetMeter.includes(':')) {
      const [footId, countStr] = targetMeter.split(':');
      const foot = FEET_BY_ID[footId];
      const count = Number(countStr);
      if (foot && count >= 1 && count <= 8) {
        const evalRes = evaluateLineAgainstMeter(line, foot, count);
        if (evalRes) {
          comparison = evalRes;
        } else {
          // Partial line in progress against locked target meter
          const expPat = foot.pattern.repeat(count);
          const clashes = [];
          for (let i = 0; i < Math.min(line.syllables.length, expPat.length); i++) {
            if (scoreSyllable(line.syllables[i], Number(expPat[i])) < 0.5) clashes.push(i);
          }
          comparison = {
            footId: foot.id,
            footName: foot.name,
            footAdj: foot.adj,
            footSize: foot.syllables,
            count,
            lengthName: LINE_LENGTHS[count - 1].name,
            meterName: `${foot.adj} ${LINE_LENGTHS[count - 1].name}`,
            key: targetMeter,
            expectedPattern: expPat,
            expectedMarks: patToMarks(expPat, foot.syllables),
            score: 0,
            percent: Math.round(
              (Math.max(0, Math.min(line.syllables.length, expPat.length) - clashes.length) / expPat.length) * 100
            ),
            clashes,
            licenses: line.elisions.map((e) => ({ type: e.type, label: e.label })),
            lenDiff: Math.abs(line.syllables.length - expPat.length),
            targetLen: expPat.length,
            inProgress: line.syllables.length < expPat.length,
          };
        }
      }
    }

    const patStr = line.syllables.map((s) => s.stress).join('');
    const shortFit = line.syllables.length <= 7 ? findFootAndSlotMatches(line.syllables) : null;

    return {
      ...line,
      pattern: patStr,
      patternMarks: patToMarks(patStr, comparison ? comparison.footSize : 2),
      daDum: patToDaDum(patStr),
      comparison,
      topMeters: ranked.slice(0, 6),
      shortFit,
    };
  });

  const rhyme = analyzeRhymeScheme(scannedLines);
  const forms = validatePoeticForms(scannedLines, rhyme);

  return {
    lineCount: scannedLines.length,
    targetMeter,
    lines: scannedLines,
    rhyme,
    forms,
    stats: getCmuIndex().stats,
  };
}

// ============================================================================
// 5. REVERSE METRICAL & RHYME SEARCH ACROSS FULL 126K CMUDICT
// ============================================================================

export function normalizePatternQuery(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/da|dum/i.test(trimmed)) {
    return trimmed
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((tok) => (tok === tok.toUpperCase() && /DUM/i.test(tok) ? '1' : '0'))
      .join('');
  }
  let out = '';
  for (const ch of trimmed) {
    if (ch === '1' || ch === '/' || ch === '´' || ch === 'S' || ch === 'X') out += '1';
    else if (ch === '2' || ch === '\\' || ch === '`') out += '2';
    else if (ch === '0' || ch === 'u' || ch === 'U' || ch === '˘' || ch === 'x' || ch === '-') out += '0';
  }
  return out;
}

export function searchDictionary(params = {}) {
  const idx = getCmuIndex();
  let pattern = normalizePatternQuery(params.pattern || '');
  const syllablesFilter = params.syllables ? Number(params.syllables) : 0;
  const posFilter = (params.pos || '').toLowerCase().trim();
  const rhymeWord = (params.rhyme || '').toLowerCase().trim();
  const likePhrase = (params.like || '').trim();
  const textQuery = (params.q || '').toLowerCase().trim();
  const substringMode = Boolean(params.substring);
  const slantRhyme = Boolean(params.slant);
  const commonOnly = Boolean(params.commonOnly);
  const limit = Math.min(120, Math.max(1, Number(params.limit) || 48));

  // If user gave an example word/phrase in `like`, extract its stress pattern automatically
  let likeMeta = null;
  if (likePhrase) {
    const line = tokenizeLine(likePhrase, 0);
    const extracted = line.syllables.map((s) => (s.stress === 1 ? '1' : '0')).join('');
    if (!pattern) pattern = extracted;
    likeMeta = {
      phrase: likePhrase,
      pattern: extracted,
      marks: patToMarks(extracted),
      daDum: patToDaDum(extracted),
      syllables: line.syllables.map((s) => s.rawSyl),
    };
  }

  // If user gave a rhyme word, resolve its ARPABET rhymeKey & assonanceKey
  let rhymeMeta = null;
  let candidatePool = null;

  if (rhymeWord) {
    const resolved = resolveWord(rhymeWord);
    const primary = resolved.variants[0];
    rhymeMeta = {
      word: rhymeWord,
      arpabet: primary.arpabet,
      rhymeKey: primary.rhymeKey,
      assonanceKey: primary.assonanceKey,
      source: resolved.source,
    };
    const perfect = idx.byRhyme.get(primary.rhymeKey) || [];
    if (slantRhyme && primary.assonanceKey) {
      const slant = idx.byAssonance.get(primary.assonanceKey) || [];
      const merged = new Set(perfect);
      for (const w of slant) merged.add(w);
      candidatePool = Array.from(merged);
    } else {
      candidatePool = perfect;
    }
  } else if (pattern && !substringMode) {
    // O(1) lookup via stress index
    const hasTwo = pattern.includes('2');
    candidatePool = hasTwo
      ? idx.byStress.get(pattern) || []
      : idx.byBinaryStress.get(pattern) || [];
  } else {
    // Iterate full dictionary (fast: ~126k keys takes <12ms in V8)
    candidatePool = Array.from(idx.dict.keys());
  }

  const results = [];
  let totalMatched = 0;

  for (let i = 0; i < candidatePool.length; i++) {
    const word = candidatePool[i];
    if (rhymeWord && word === rhymeWord) continue;
    const entry = idx.dict.get(word);
    if (!entry) continue;
    if (commonOnly && !entry.isCommon) continue;
    if (textQuery && !word.includes(textQuery)) continue;

    // Pick best matching variant
    let matchedVar = null;
    for (const v of entry.variants) {
      if (syllablesFilter && v.syllablesCount !== syllablesFilter) continue;
      if (pattern) {
        const binSoft = v.stress.replace(/2/g, '0');
        const binHard = v.stress.replace(/2/g, '1');
        const hit = substringMode
          ? v.stress.includes(pattern) || binSoft.includes(pattern) || binHard.includes(pattern)
          : v.stress === pattern || binSoft === pattern || binHard === pattern;
        if (!hit) continue;
      }
      matchedVar = v;
      break;
    }
    if (!matchedVar) continue;

    // POS filter
    const posTags = inferPosTags(word);
    if (posFilter && posFilter !== 'all') {
      if (posFilter === 'heteronym' && !entry.isHeteronym) continue;
      else if (posFilter !== 'heteronym' && !posTags.includes(posFilter)) continue;
    }

    totalMatched++;
    if (results.length < limit) {
      const isPerfectRhyme = Boolean(rhymeMeta && matchedVar.rhymeKey === rhymeMeta.rhymeKey);
      results.push({
        word,
        arpabet: matchedVar.arpabet,
        stress: matchedVar.stress,
        marks: patToMarks(matchedVar.stress),
        syllablesCount: matchedVar.syllablesCount,
        rhymeKey: matchedVar.rhymeKey,
        posTags,
        isCommon: entry.isCommon,
        isHeteronym: entry.isHeteronym,
        rhymeType: rhymeMeta ? (isPerfectRhyme ? 'perfect' : 'slant') : null,
      });
    }
  }

  // Sort results: perfect rhymes before slant, common words first, shorter/cleaner words first
  results.sort((a, b) => {
    if (a.rhymeType !== b.rhymeType) {
      if (a.rhymeType === 'perfect') return -1;
      if (b.rhymeType === 'perfect') return 1;
    }
    if (a.isCommon !== b.isCommon) return a.isCommon ? -1 : 1;
    return a.word.length - b.word.length || a.word.localeCompare(b.word);
  });

  const exactFeet = pattern
    ? FEET.filter((f) => f.pattern === pattern).map((f) => ({ id: f.id, name: f.name, mnemonic: f.mnemonic }))
    : [];

  return {
    query: { pattern, syllables: syllablesFilter || null, pos: posFilter || null, rhyme: rhymeWord || null, like: likePhrase || null, commonOnly },
    patternMarks: pattern ? patToMarks(pattern) : '',
    patternDaDum: pattern ? patToDaDum(pattern) : '',
    exactFeet,
    likeMeta,
    rhymeMeta,
    totalMatched,
    results,
  };
}

// ============================================================================
// 6. "COMPLETE THIS LINE" SOLVER (LOCKED METER + OPTIONAL RHYME CONSTRAINT)
// ============================================================================

export function completeLine(params = {}) {
  const partialLine = String(params.line || '').trim();
  const targetMeter = params.targetMeter || 'iamb:5';
  const rhymeWith = (params.rhymeWith || '').toLowerCase().trim();
  const limit = Math.min(40, Math.max(4, Number(params.limit) || 24));

  const [footId, countStr] = targetMeter.split(':');
  const foot = FEET_BY_ID[footId] || FEET_BY_ID.iamb;
  const count = Math.min(8, Math.max(1, Number(countStr) || 5));
  const fullTargetPat = foot.pattern.repeat(count);

  const scanned = partialLine ? tokenizeLine(partialLine, 0) : { syllables: [] };
  const currentCount = scanned.syllables.length;

  if (currentCount >= fullTargetPat.length) {
    return {
      complete: true,
      meterName: `${foot.adj} ${LINE_LENGTHS[count - 1].name}`,
      currentSyllables: currentCount,
      targetSyllables: fullTargetPat.length,
      neededPattern: '',
      neededMarks: '',
      suggestions: [],
    };
  }

  const needed = fullTargetPat.slice(currentCount);
  const idx = getCmuIndex();
  const suggestions = [];
  const seen = new Set();

  // Helper to exclude spelled-out acronyms/initialisms like dna, jfk, nba, aaa
  const isLikelyAcronym = (w, sylCount) => {
    if (w.length <= 1) return false;
    if (!/[aeiouy]/.test(w)) return true;
    if (w.length >= 3 && sylCount >= w.length && !/^(area|idea|asia|ohio|iowa|aria)$/.test(w)) return true;
    return false;
  };

  // Helper to get common+clean words for a stress pattern (optionally rhyming)
  const getWords = (pat, requireRhyme = false, cap = 40) => {
    const res = searchDictionary({
      pattern: pat,
      rhyme: requireRhyme ? rhymeWith : '',
      commonOnly: !requireRhyme,
      limit: cap,
    }).results.filter((r) => !isLikelyAcronym(r.word, r.syllablesCount));
    if (res.length < 4 && !requireRhyme) {
      return searchDictionary({ pattern: pat, commonOnly: false, limit: cap }).results.filter(
        (r) => !isLikelyAcronym(r.word, r.syllablesCount)
      );
    }
    return res;
  };

  // Strategy 1: Single-word exact completion (for remaining 1-6 syllables)
  if (needed.length <= 6) {
    const singles = getWords(needed, Boolean(rhymeWith), 30).slice(0, 8);
    for (const s of singles) {
      if (seen.has(s.word)) continue;
      seen.add(s.word);
      suggestions.push({
        text: s.word,
        pattern: needed,
        marks: patToMarks(needed),
        strategy: 'single-word',
        rhymeKey: s.rhymeKey,
      });
    }
  }

  // Strategy 2: Two-word grammatical completions (preposition/article/adj + noun/verb)
  const maxStep = Math.min(needed.length, 6);
  const stepPat = needed.slice(0, maxStep);
  const isFinalStep = maxStep === needed.length;

  // Curated natural lead-in phrases by stress pattern to produce genuinely poetic completions
  const leadWords = {
    '0': ['the', 'a', 'in', 'to', 'of', 'by', 'with', 'from', 'my', 'thy', 'and'],
    '1': ['dark', 'bright', 'gold', 'wild', 'soft', 'cold', 'deep', 'sweet', 'still', 'old'],
    '00': ['in the', 'to the', 'of the', 'by the', 'on a', 'with a', 'through the', 'from the'],
    '01': ['above', 'beneath', 'beyond', 'before', 'within', 'without', 'around', 'among', 'alone', 'asleep'],
    '10': ['golden', 'silver', 'silent', 'autumn', 'winter', 'crimson', 'velvet', 'gentle', 'distant', 'shadowed'],
    '100': ['whispering', 'shimmering', 'wandering', 'delicate', 'silvery', 'luminous', 'solitary'],
    '010': ['eternal', 'forgotten', 'enchanted', 'celestial', 'majestic', 'unbroken'],
    '001': ['underneath', 'evermore', 'unaware', 'overcome'],
  };

  for (let cut = 1; cut < stepPat.length && suggestions.length < limit; cut++) {
    const leftPat = stepPat.slice(0, cut);
    const rightPat = stepPat.slice(cut);
    const leftChoices = leadWords[leftPat];
    if (!leftChoices) continue;

    const rightWords = getWords(rightPat, isFinalStep && Boolean(rhymeWith), 16);
    if (!rightWords.length) continue;

    for (let i = 0; i < Math.min(8, rightWords.length) && suggestions.length < limit; i++) {
      const lWord = leftChoices[(i * 3 + cut) % leftChoices.length];
      const rWord = rightWords[i].word;
      if (lWord === rWord || FUNCTION_WORDS.has(rWord)) continue;
      // Avoid awkward "a" before vowel sound
      if (lWord === 'a' && idx.dict.get(rWord)?.variants[0]?.startsWithVowel) continue;
      if (lWord === 'an' && !idx.dict.get(rWord)?.variants[0]?.startsWithVowel) continue;

      const phrase = `${lWord} ${rWord}`;
      if (seen.has(phrase)) continue;
      seen.add(phrase);
      suggestions.push({
        text: phrase,
        pattern: stepPat,
        marks: patToMarks(stepPat),
        strategy: isFinalStep ? 'phrase-complete' : 'next-chunk',
        rhymeKey: rightWords[i].rhymeKey,
      });
    }
  }

  return {
    complete: false,
    meterName: `${foot.adj} ${LINE_LENGTHS[count - 1].name}`,
    currentSyllables: currentCount,
    targetSyllables: fullTargetPat.length,
    neededPattern: needed,
    neededMarks: patToMarks(needed),
    neededDaDum: patToDaDum(needed),
    stepPattern: stepPat,
    isPartialChunk: !isFinalStep,
    rhymeWith: rhymeWith || null,
    suggestions: suggestions.slice(0, limit),
  };
}
