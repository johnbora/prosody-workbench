# Prosody Workbench

Full-stack English poetry prosody, scansion, meter, rhyme, and poetic form workbench backed by the complete CMU Pronouncing Dictionary (125,938 unique headwords, 135,037 pronunciations with ARPABET stress levels `0`/`1`/`2`) and a rule-based grapheme-to-phoneme (G2P) fallback for out-of-vocabulary words.

## Features

- **Interactive Scansion Editor**: Multi-line verse editor with clickable syllable stress overrides (`˘`, `´`, `` ` ``), context-aware heteronym POS disambiguation (`noun`/`verb`), clickable caesura (`||`) markers, ARPABET inspection, and detection of poetic licenses (feminine endings, catalexis, acephalous lines, elision/synaloepha, initial trochaic inversion, pyrrhic–spondee pairs).
- **Meter & Form Matcher**: Line-by-line scoring against all 15 classical metrical feet × Monometer–Octameter, ARPABET strict & slant rhyme-scheme analysis, and whole-poem validators for Shakespearean Sonnet, Petrarchan Sonnet, Blank Verse, Ballad / Common Meter, Limerick, Villanelle, Spenserian Stanza, and Heroic Couplets.
- **Reverse Metrical & Rhyme Search**: Query all 125,938 CMUdict words by stress pattern, syllable count, part of speech, rhyme sound (perfect or slant), or an example word/phrase, plus a **Complete This Line** solver for any locked target meter and optional end rhyme.
- **Audio & Visual Aids**: Synchronized Web Audio rhythm playback with adjustable tempo and caesura breath pauses, plus an interactive Meter Atlas and Foot × Length Blueprint Matrix.

## Local Development

```bash
npm test
npm run dev
```
