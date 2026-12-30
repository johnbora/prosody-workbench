import test from 'node:test';
import assert from 'node:assert/strict';

import { getCmuIndex, resolveWord } from '../lib/cmu.mjs';
import { scanPoem, searchDictionary, completeLine } from '../lib/prosody.mjs';
import { PRESETS, FEET, LINE_LENGTHS } from '../lib/meters.mjs';

test('CMUdict loads all ~126k unique headwords and ~135k pronunciations quickly', () => {
  const { stats } = getCmuIndex();
  assert.ok(stats.uniqueWords > 120000, `Expected >120k unique words, got ${stats.uniqueWords}`);
  assert.ok(stats.totalPronunciations > 130000, `Expected >130k pronunciations, got ${stats.totalPronunciations}`);
  assert.ok(stats.rhymeClasses > 10000, `Expected >10k rhyme classes, got ${stats.rhymeClasses}`);
  assert.equal(FEET.length, 15);
  assert.equal(LINE_LENGTHS.length, 8);
});

test('Heteronym POS disambiguation distinguishes noun vs verb stress in context', () => {
  const verbCtx = resolveWord('record', 'to');
  const nounCtx = resolveWord('record', 'a');
  assert.equal(verbCtx.variants[verbCtx.recommendedVariant].posTag, 'verb');
  assert.equal(verbCtx.variants[verbCtx.recommendedVariant].stress, '01');
  assert.equal(nounCtx.variants[nounCtx.recommendedVariant].posTag, 'noun');
  assert.equal(nounCtx.variants[nounCtx.recommendedVariant].stress, '10');
});

test('Rule-based G2P fallback handles out-of-vocabulary invented words cleanly', () => {
  const oov = resolveWord('cyberpoetical');
  assert.equal(oov.source, 'g2p');
  assert.ok(oov.variants[0].syllablesCount >= 4);
  assert.ok(oov.variants[0].arpabet.length > 0);
});

test('Shakespeare Sonnet 18 validates as Shakespearean Sonnet with ABAB CDCD EFEF GG', () => {
  const res = scanPoem(PRESETS.sonnet18.text, { targetMeter: 'iamb:5' });
  assert.equal(res.lineCount, 14);
  const shakes = res.forms.find((f) => f.id === 'shakespearean-sonnet');
  assert.ok(shakes, 'Shakespearean Sonnet form validator should be present');
  assert.equal(shakes.passed, true, `Expected Sonnet 18 to pass: ${JSON.stringify(shakes.checks)}`);
});

test('Milton Petrarchan Sonnet validates as Petrarchan Sonnet', () => {
  const res = scanPoem(PRESETS.petrarchan.text, { targetMeter: 'iamb:5' });
  assert.equal(res.lineCount, 14);
  const pet = res.forms.find((f) => f.id === 'petrarchan-sonnet');
  assert.ok(pet, 'Petrarchan Sonnet validator should be present');
  assert.equal(pet.passed, true, `Expected Milton sonnet to pass: ${JSON.stringify(pet.checks)}`);
});

test('Hamlet soliloquy detects feminine endings, blank verse, and caesurae', () => {
  const res = scanPoem(PRESETS.blankVerse.text, { targetMeter: 'iamb:5' });
  const line1 = res.lines[0];
  assert.ok(
    line1.comparison.licenses.some((l) => l.type === 'feminine_ending'),
    'Line 1 ("that is the question") should detect feminine ending'
  );
  assert.ok(line1.caesuraAfter.length >= 1, 'Line 1 should detect medial punctuation caesura');
  const bv = res.forms.find((f) => f.id === 'blank-verse');
  assert.ok(bv && bv.passed, `Expected Blank Verse to pass: ${JSON.stringify(bv)}`);
});

test('Poe Raven detects Trochaic Octameter and Byron detects Anapestic Tetrameter', () => {
  const poe = scanPoem(PRESETS.raven.text, { targetMeter: 'auto' });
  assert.equal(poe.lines[0].comparison.key, 'trochee:8');
  assert.ok(poe.lines[0].comparison.percent >= 85);

  const byron = scanPoem(PRESETS.byron.text, { targetMeter: 'auto' });
  assert.equal(byron.lines[0].comparison.key, 'anapest:4');
  assert.ok(byron.lines[0].comparison.percent >= 80);
});

test('Limerick and Ballad / Common Meter validate cleanly', () => {
  const lim = scanPoem(PRESETS.limerick.text);
  const limForm = lim.forms.find((f) => f.id === 'limerick');
  assert.ok(limForm && limForm.passed, `Expected Limerick to pass: ${JSON.stringify(limForm)}`);

  const bal = scanPoem(PRESETS.ballad.text);
  const balForm = bal.forms.find((f) => f.id === 'ballad-common');
  assert.ok(balForm && balForm.passed, `Expected Ballad Meter to pass: ${JSON.stringify(balForm)}`);
});

test('Spenserian Stanza validates 8x IP + 1x Alexandrine + ABABBCBCC', () => {
  const sp = scanPoem(PRESETS.spenserian.text);
  const spForm = sp.forms.find((f) => f.id === 'spenserian-stanza');
  assert.ok(spForm && spForm.passed, `Expected Spenserian Stanza to pass: ${JSON.stringify(spForm)}`);
});

test('Poetic licenses: initial trochaic inversion and pyrrhic-spondee pair', () => {
  const inv = scanPoem('Now is the winter of our discontent', { targetMeter: 'iamb:5' });
  assert.ok(
    inv.lines[0].comparison.licenses.some((l) => l.type === 'trochaic_inversion'),
    'Should detect initial trochaic inversion'
  );
  const ionic = scanPoem('When to the sessions of sweet silent thought', { targetMeter: 'iamb:5' });
  assert.ok(
    ionic.lines[0].comparison.licenses.some((l) => l.type === 'pyrrhic_spondee'),
    'Should detect pyrrhic-spondee pair'
  );
});

test('Reverse metrical & rhyme search queries full CMUdict accurately', () => {
  const dactyls = searchDictionary({ pattern: '100', limit: 20 });
  assert.ok(dactyls.totalMatched > 5000, `Expected >5000 dactylic words in CMUdict, got ${dactyls.totalMatched}`);

  const rhymesWithNight = searchDictionary({ rhyme: 'night', pattern: '01', limit: 20 });
  assert.ok(rhymesWithNight.results.some((r) => r.word === 'delight'), 'delight should match 01 rhyme with night');

  const likeSearch = searchDictionary({ like: 'tomorrow', commonOnly: true, limit: 20 });
  assert.equal(likeSearch.likeMeta.pattern, '010');
  assert.ok(likeSearch.totalMatched > 100, `Expected >100 common amphibrachs, got ${likeSearch.totalMatched}`);
  const remSearch = searchDictionary({ like: 'tomorrow', q: 'remem', limit: 10 });
  assert.ok(remSearch.results.some((r) => r.word === 'remember'));
});

test('Complete This Line solver finds meter + rhyme completions', () => {
  const comp = completeLine({
    line: 'Shall I compare thee to a',
    targetMeter: 'iamb:5',
    rhymeWith: 'may',
  });
  assert.equal(comp.complete, false);
  assert.equal(comp.neededPattern, '101');
  assert.ok(comp.suggestions.length > 0, 'Should suggest 101 completions rhyming with may');
});
