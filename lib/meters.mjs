/**
 * Canonical definitions of all 15 classical & English metrical feet,
 * all 8 line lengths (Monometer through Octameter), poetic form specifications,
 * and curated literary presets for testing and demonstration.
 */

export const FEET = [
  {
    id: 'iamb',
    name: 'Iamb',
    adj: 'Iambic',
    pattern: '01',
    syllables: 2,
    mnemonic: 'da-DUM',
    common: true,
    feel: 'Natural English speech, rising heartbeat — backbone of sonnets and blank verse.',
    examples: ['a-BOVE', 're-TURN', 'be-HOLD', 'the SUN'],
    line: "Shall I compare thee to a summer's day?",
    author: 'William Shakespeare',
  },
  {
    id: 'trochee',
    name: 'Trochee',
    adj: 'Trochaic',
    pattern: '10',
    syllables: 2,
    mnemonic: 'DUM-da',
    common: true,
    feel: 'Falling, urgent, incantatory — common in chants, spells, and driving ballads.',
    examples: ['GAR-den', 'SIL-ver', 'TI-ger', 'SHAD-ow'],
    line: 'Once upon a midnight dreary, while I pondered, weak and weary,',
    author: 'Edgar Allan Poe',
  },
  {
    id: 'spondee',
    name: 'Spondee',
    adj: 'Spondaic',
    pattern: '11',
    syllables: 2,
    mnemonic: 'DUM-DUM',
    common: true,
    feel: 'Heavy, slow, emphatic — substituted inside lighter meters for gravity and punch.',
    examples: ['HEART-BREAK', 'MOON-LIGHT', 'EARTH-QUAKE', 'DARK NIGHT'],
    line: 'Break, break, break, on thy cold gray stones, O Sea!',
    author: 'Alfred, Lord Tennyson',
  },
  {
    id: 'pyrrhic',
    name: 'Pyrrhic',
    adj: 'Pyrrhic',
    pattern: '00',
    syllables: 2,
    mnemonic: 'da-da',
    common: false,
    feel: 'Light, hurried unstressed bridge — frequently paired with a following spondee.',
    examples: ['in the', 'of a', 'to the', 'and a'],
    line: 'When the blood creeps and the nerves prick',
    author: 'Alfred, Lord Tennyson',
  },
  {
    id: 'anapest',
    name: 'Anapest',
    adj: 'Anapestic',
    pattern: '001',
    syllables: 3,
    mnemonic: 'da-da-DUM',
    common: true,
    feel: 'Galloping, forward-rushing, musical or comic — cavalry rhythms and limericks.',
    examples: ['un-der-STAND', 'in-ter-VENE', 'ser-e-NADE', 'in the DARK'],
    line: 'The Assyrian came down like the wolf on the fold,',
    author: 'Lord Byron',
  },
  {
    id: 'dactyl',
    name: 'Dactyl',
    adj: 'Dactylic',
    pattern: '100',
    syllables: 3,
    mnemonic: 'DUM-da-da',
    common: true,
    feel: 'Sweeping, waltzing, stately or driving — Homeric epic and Longfellow.',
    examples: ['PO-e-try', 'EL-e-phant', 'MER-ri-ly', 'MUR-mur-ing'],
    line: 'This is the forest primeval. The murmuring pines and the hemlocks,',
    author: 'Henry Wadsworth Longfellow',
  },
  {
    id: 'amphibrach',
    name: 'Amphibrach',
    adj: 'Amphibrachic',
    pattern: '010',
    syllables: 3,
    mnemonic: 'da-DUM-da',
    common: true,
    feel: 'Rocking, buoyant, cradle-like — frequent in playful narrative verse and limericks.',
    examples: ['to-MOR-row', 're-MEM-ber', 'for-EV-er', 'ho-RI-zon'],
    line: 'There once was a maiden from golden Montana',
    author: 'Traditional',
  },
  {
    id: 'cretic',
    name: 'Cretic (Amphimacer)',
    adj: 'Cretic',
    pattern: '101',
    syllables: 3,
    mnemonic: 'DUM-da-DUM',
    common: false,
    feel: 'Symmetrical, taut, declamatory — stressed bookends framing a light center.',
    examples: ['AF-ter-NOON', 'EV-er-GREEN', 'SUM-mer-TIME', 'BUR-ning BRIGHT'],
    line: 'Evergreen afternoon, golden light fading fast',
    author: 'Classical',
  },
  {
    id: 'bacchius',
    name: 'Bacchius',
    adj: 'Bacchic',
    pattern: '011',
    syllables: 3,
    mnemonic: 'da-DUM-DUM',
    common: false,
    feel: 'Rising into double weight — solemn, ceremonial, or dramatically arresting.',
    examples: ['the BLACK-BIRD', 'a MOON-BEAM', 'the DARK NIGHT', 'the WILD SEA'],
    line: 'The blackbird, the moonlight, the dark night descending',
    author: 'Classical',
  },
  {
    id: 'antibacchius',
    name: 'Antibacchius',
    adj: 'Antibacchic',
    pattern: '110',
    syllables: 3,
    mnemonic: 'DUM-DUM-da',
    common: false,
    feel: 'Heavy opening tapering off — reflective, weighted, lingering cadence.',
    examples: ['HEART-BRO-ken', 'DARK SHAD-ow', 'COLD WA-ter', 'WILD RI-ver'],
    line: 'Heartbroken, cold water, dark shadow lingers',
    author: 'Classical',
  },
  {
    id: 'molossus',
    name: 'Molossus',
    adj: 'Molossic',
    pattern: '111',
    syllables: 3,
    mnemonic: 'DUM-DUM-DUM',
    common: false,
    feel: 'Three consecutive heavy stresses — monumental, slow, thunderous.',
    examples: ['OLD STONE WALL', 'ONE TWO THREE', 'DARK COLD NIGHT', 'DEEP BLUE SEA'],
    line: 'Break, break, break — cold gray stones',
    author: 'Classical',
  },
  {
    id: 'tribrach',
    name: 'Tribrach',
    adj: 'Tribrachic',
    pattern: '000',
    syllables: 3,
    mnemonic: 'da-da-da',
    common: false,
    feel: 'Rapid, fluttering run of three unstressed beats — used for swift transitions.',
    examples: ['in-to the', 'o-ver a', 'un-der the'],
    line: 'Into the shadows and over a hill',
    author: 'Classical',
  },
  {
    id: 'choriamb',
    name: 'Choriamb',
    adj: 'Choriambic',
    pattern: '1001',
    syllables: 4,
    mnemonic: 'DUM-da-da-DUM',
    common: false,
    feel: 'Trochee + Iamb fused — lyrical, sweeping, prized in Sapphics and Swinburne.',
    examples: ['OV-er the SEA', 'FALL-ing a-SLEEP', 'WIN-ter re-TURNS', 'SIL-ver and GOLD'],
    line: 'Over the sea, winter returns, silver and gold',
    author: 'Sapphic / Swinburne',
  },
  {
    id: 'paeon1',
    name: 'First Paeon',
    adj: 'Paeonic',
    pattern: '1000',
    syllables: 4,
    mnemonic: 'DUM-da-da-da',
    common: false,
    feel: 'Cascading fall — one strong impulse followed by three light syllables.',
    examples: ['MEL-an-chol-y', 'NEC-es-sar-y', 'SOL-i-tar-y', 'ORD-i-nar-y'],
    line: 'Melancholy, solitary, wandering far',
    author: 'Classical',
  },
  {
    id: 'ionic',
    name: 'Ionic (a minore)',
    adj: 'Ionic',
    pattern: '0011',
    syllables: 4,
    mnemonic: 'da-da-DUM-DUM',
    common: false,
    feel: 'Light lead-in landing on twin heavy beats — hypnotic, surging rhythm.',
    examples: ['in the DEEP NIGHT', 'to the MOON-LIGHT', 'by the SEA-SHORE', 'in the DARK WOOD'],
    line: 'In the deep night, by the seashore, to the moonlight',
    author: 'Classical / Kipling',
  },
];

export const FEET_BY_ID = Object.fromEntries(FEET.map((f) => [f.id, f]));

export const LINE_LENGTHS = [
  { n: 1, name: 'Monometer' },
  { n: 2, name: 'Dimeter' },
  { n: 3, name: 'Trimeter' },
  { n: 4, name: 'Tetrameter' },
  { n: 5, name: 'Pentameter' },
  { n: 6, name: 'Hexameter' },
  { n: 7, name: 'Heptameter' },
  { n: 8, name: 'Octameter' },
];

export const PRESETS = {
  sonnet18: {
    label: 'Shakespeare — Sonnet 18 (Shakespearean Sonnet)',
    meter: 'iamb:5',
    text: `Shall I compare thee to a summer's day?
Thou art more lovely and more temperate:
Rough winds do shake the darling buds of May,
And summer's lease hath all too short a date:
Sometime too hot the eye of heaven shines,
And often is his gold complexion dimmed;
And every fair from fair sometime declines,
By chance, or nature's changing course, untrimmed;
But thy eternal summer shall not fade,
Nor lose possession of that fair thou ow'st;
Nor shall Death brag thou wander'st in his shade,
When in eternal lines to time thou grow'st:
So long as men can breathe, or eyes can see,
So long lives this, and this gives life to thee.`,
  },
  petrarchan: {
    label: 'Milton — When I Consider (Petrarchan Sonnet)',
    meter: 'iamb:5',
    text: `When I consider how my light is spent,
Ere half my days, in this dark world and wide,
And that one talent which is death to hide
Lodged with me useless, though my soul more bent
To serve therewith my Maker, and present
My true account, lest he returning chide;
Doth God exact day-labor, light denied?
I fondly ask. But Patience, to prevent
That murmur, soon replies, God doth not need
Either man's work or his own gifts; who best
Bear his mild yoke, they serve him best. His state
Is kingly. Thousands at his bidding speed
And post o'er land and ocean without rest:
They also serve who only stand and wait.`,
  },
  blankVerse: {
    label: 'Shakespeare — Hamlet Soliloquy (Blank Verse + Feminine Endings)',
    meter: 'iamb:5',
    text: `To be, or not to be, that is the question:
Whether 'tis nobler in the mind to suffer
The slings and arrows of outrageous fortune,
Or to take arms against a sea of troubles,
And by opposing end them.`,
  },
  ballad: {
    label: 'Dickinson — Because I Could Not Stop (Ballad / Common Meter)',
    meter: 'auto',
    text: `Because I could not stop for Death,
He kindly stopped for me;
The Carriage held but just Ourselves
And Immortality.`,
  },
  raven: {
    label: 'Poe — The Raven (Trochaic Octameter)',
    meter: 'trochee:8',
    text: `Once upon a midnight dreary, while I pondered, weak and weary,
Over many a quaint and curious volume of forgotten lore,`,
  },
  byron: {
    label: 'Byron — Sennacherib (Anapestic Tetrameter)',
    meter: 'anapest:4',
    text: `The Assyrian came down like the wolf on the fold,
And his cohorts were gleaming in purple and gold;
And the sheen of their spears was like stars on the sea,
When the blue wave rolls nightly on deep Galilee.`,
  },
  limerick: {
    label: 'Classic Limerick (Anapestic 3-3-2-2-3, AABBA)',
    meter: 'auto',
    text: `There once was a poet from Kent,
Whose verses were clever and bent,
He counted each beat,
In galloping feet,
And vanished wherever he went.`,
  },
  spenserian: {
    label: 'Spenser — Faerie Queene Opening (Spenserian Stanza)',
    meter: 'auto',
    text: `A gentle knight was pricking on the plain,
Yclad in mighty arms and silver shield,
Wherein old dints of deep wounds did remain,
The cruel marks of many a bloody field;
Yet arms till that time did he never wield:
His angry steed did chide his foaming bit,
As much disdaining to the curb to yield:
Full jolly knight he seemed, and fair did sit,
As one for knightly jousts and fierce encounters fit.`,
  },
  heteronyms: {
    label: 'Heteronym POS Showcase (record, present, desert, rebel)',
    meter: 'iamb:5',
    text: `To record a record in the present day,
We present a desert where no rebels stay.`,
  },
  dactylic: {
    label: 'Longfellow — Evangeline (Dactylic Hexameter)',
    meter: 'dactyl:6',
    text: `This is the forest primeval. The murmuring pines and the hemlocks,
Bearded with moss, and in garments green, indistinct in the twilight,`,
  },
};

export function patToMarks(patStr, footSize = 0) {
  let out = '';
  for (let i = 0; i < patStr.length; i++) {
    if (footSize > 0 && i > 0 && i % footSize === 0) out += ' | ';
    else if (i > 0) out += ' ';
    const ch = patStr[i];
    out += ch === '1' ? '´' : ch === '2' ? '`' : '˘';
  }
  return out;
}

export function patToDaDum(patStr) {
  return patStr
    .split('')
    .map((c) => (c === '1' ? 'DUM' : c === '2' ? 'Dum' : 'da'))
    .join('-');
}
