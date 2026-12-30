/**
 * Complete CMU Pronouncing Dictionary loader (~125,938 unique headwords,
 * 135,037 pronunciations) + fast in-memory stress/rhyme/assonance indexes,
 * heteronym POS disambiguation, orthographic-to-ARPABET syllable aligner,
 * and rule-based G2P fallback for out-of-vocabulary words.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, '../data/cmu-compact.tsv.gz');

export const FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'yet', 'so', 'of', 'in', 'on', 'at', 'to', 'by',
  'from', 'with', 'as', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'has', 'have', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'if', 'than', 'that', 'this', 'these', 'those',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'thou', 'thee', 'thy', 'he', 'him', 'his', 'she', 'her', 'it', 'its',
  'they', 'them', 'their', 'who', 'whom', 'whose', 'which', 'what', 'when', 'where', 'while', 'how', 'not', 'no',
  'o', 'oh', 'ere', 'tis', "'tis", 'twas', "'twas", 'oer', "o'er", 'eer', "e'er", 'art', 'doth', 'hath', 'hast', 'wert',
  'into', 'onto', 'unto', 'upon', 'till', 'til', "'til",
]);

/**
 * Classic English stress-shifting heteronyms.
 * Maps word -> { noun: stressPattern, verb: stressPattern }
 * Used to annotate CMUdict variants with POS tags and auto-disambiguate in context.
 */
export const HETERONYM_POS = {
  present: { noun: '10', verb: '01', adj: '10' },
  record: { noun: '10', verb: '01' },
  desert: { noun: '10', verb: '01' },
  object: { noun: '10', verb: '01' },
  rebel: { noun: '10', verb: '01' },
  project: { noun: '10', verb: '01' },
  conduct: { noun: '10', verb: '01' },
  conflict: { noun: '10', verb: '01' },
  contrast: { noun: '10', verb: '01' },
  produce: { noun: '10', verb: '01' },
  refuse: { noun: '10', verb: '01' },
  minute: { noun: '10', adj: '01' },
  content: { noun: '10', adj: '01', verb: '01' },
  permit: { noun: '10', verb: '01' },
  suspect: { noun: '10', verb: '01' },
  address: { noun: '10', verb: '01' },
  insult: { noun: '10', verb: '01' },
  progress: { noun: '10', verb: '01' },
  subject: { noun: '10', verb: '01' },
  convict: { noun: '10', verb: '01' },
  increase: { noun: '10', verb: '01' },
  perfect: { adj: '10', verb: '01' },
  compact: { noun: '10', adj: '01', verb: '01' },
  entrance: { noun: '10', verb: '01' },
  torment: { noun: '10', verb: '01' },
  protest: { noun: '10', verb: '01' },
  survey: { noun: '10', verb: '01' },
  recess: { noun: '10', verb: '01' },
  console: { noun: '10', verb: '01' },
  digest: { noun: '10', verb: '01' },
  export: { noun: '10', verb: '01' },
  import: { noun: '10', verb: '01' },
  extract: { noun: '10', verb: '01' },
  impact: { noun: '10', verb: '01' },
  insert: { noun: '10', verb: '01' },
  invite: { noun: '10', verb: '01' },
  refund: { noun: '10', verb: '01' },
  reject: { noun: '10', verb: '01' },
  repeat: { noun: '10', verb: '01' },
  reprint: { noun: '10', verb: '01' },
  research: { noun: '10', verb: '01' },
  transfer: { noun: '10', verb: '01' },
  transport: { noun: '10', verb: '01' },
  upset: { noun: '10', verb: '01', adj: '01' },
  invalid: { noun: '100', adj: '010' },
  attribute: { noun: '102', verb: '010' },
  envelope: { noun: '102', verb: '010' },
  separate: { adj: '100', verb: '102' },
  deliberate: { adj: '0100', verb: '0102' },
  moderate: { adj: '100', verb: '102' },
  intimate: { adj: '100', verb: '102' },
  advocate: { noun: '100', verb: '102' },
  estimate: { noun: '100', verb: '102' },
  alternate: { adj: '100', verb: '102' },
};

// Context triggers for heteronym POS disambiguation
const NOUN_PRECEDERS = new Set([
  'a', 'an', 'the', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'thy', 'this', 'that', 'these', 'those',
  'some', 'any', 'no', 'every', 'each', 'one', 'two', 'three', 'first', 'last', 'old', 'new', 'great', 'good',
  'dark', 'bright', 'cold', 'warm', 'golden', 'silver', 'ancient', 'silent', 'wild', 'deep', 'long', 'short',
  'of', 'in', 'on', 'at', 'by', 'from', 'with', 'for', 'through', 'into', 'upon', 'under', 'over', 'beneath',
]);
const VERB_PRECEDERS = new Set([
  'to', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'do', 'does', 'did',
  'not', 'never', 'always', 'still', 'now', 'soon', 'we', 'i', 'you', 'they', 'thou', 'who', 'and',
]);

// Curated common poetic / everyday English vocabulary for quality ranking in search & completers
const COMMON_WORDS = new Set([
  'a','an','the','and','or','but','of','in','on','at','to','by','for','from','with','as','is','am','are','was','were','be','been',
  'day','night','light','bright','dark','sun','moon','star','sky','sea','wind','rain','snow','storm','cloud','fire','flame','stone',
  'gold','silver','heart','soul','dream','song','voice','time','rose','thorn','leaf','tree','wave','shore','cold','warm','soft','deep',
  'wild','still','sweet','pure','clear','true','free','far','near','high','low','old','new','gray','blue','green','red','white','black',
  'love','hope','grief','joy','peace','grace','fate','breath','dawn','dusk','mist','frost','bloom','spark','shade','gleam','stream','vale',
  'hill','peak','glade','brook','wing','bird','hawk','dove','wood','field','earth','world','life','death','eye','eyes','hand','face','mind',
  'sleep','wake','walk','run','fly','sing','speak','hear','see','feel','know','think','find','keep','hold','fall','rise','fade','shine',
  'burn','glow','flow','blow','grow','wait','stay','go','come','leave','turn','break','stand','bear','give','take','make','live','die',
  'above','afraid','again','against','alive','alone','along','aloud','among','apart','appear','arise','around','arrive','ascend','aside',
  'asleep','await','awake','aware','away','awhile','because','become','before','begin','behold','believe','belong','below','beneath',
  'beside','bestow','betray','between','beyond','caress','cascade','command','compare','complete','compose','conceal','confess','contain',
  'control','create','decay','deceive','decide','declare','decline','defeat','defend','define','delay','delight','demand','depart','depend',
  'descend','describe','deserve','design','desire','despair','despite','destroy','devour','direct','discern','display','dissolve','divide',
  'divine','eclipse','embrace','emerge','endure','engage','enjoy','enough','enrich','entire','entwine','erase','escape','esteem','event',
  'exact','exalt','exceed','exchange','excite','exclaim','exhale','exist','expand','expect','explain','explore','express','extend','extreme',
  'farewell','forbid','forget','forgive','forlorn','forsake','fulfill','guitar','herself','himself','ideal','ignite','ignore','immense',
  'implore','impose','impress','improve','incline','include','indeed','inflame','inform','infuse','inhale','inside','insist','inspire',
  'instead','intense','intent','invade','invent','invite','invoke','involve','itself','lament','machine','maintain','marine','mature',
  'myself','neglect','obey','obscure','observe','obtain','occur','offend','opaque','oppose','ordain','outside','parade','perceive','perform',
  'perhaps','persist','persuade','polite','possess','precede','precise','predict','prefer','prepare','preserve','preside','presume','pretend',
  'prevail','prevent','proceed','proclaim','profound','prolong','promote','protect','provide','provoke','pursue','ravine','recall','recede',
  'receive','recite','recline','redeem','reduce','refine','reflect','reform','refrain','refresh','regain','regard','regret','rejoice',
  'relate','relax','release','relent','relieve','rely','remain','remark','remind','remorse','remote','remove','renew','renown','repair',
  'repeat','repent','replace','reply','report','repose','request','require','resound','respect','respond','restore','restrain','result',
  'resume','retain','retire','retreat','return','reveal','revenge','revere','reverse','review','revive','revolt','revolve','reward','romance',
  'routine','salute','serene','severe','sincere','subdue','sublime','submit','subside','succeed','succumb','suffice','suggest','superb',
  'supply','support','suppose','supreme','surpass','surprise','surround','survive','sustain','terrain','today','tonight','toward','towards',
  'transform','translate','unborn','unbound','unclear','undo','unfold','unfurl','unheard','unite','unknown','unless','unlike','unlock',
  'unseen','until','untold','untrue','unveil','unwind','unwise','uphold','upon','within','without',
  'after','amber','ancient','angel','anger','answer','apple','april','arbor','ardent','arrow','ashes','aspen','autumn','ballad','banner',
  'barren','battle','beacon','beauty','beckon','better','bitter','blanket','blossom','body','border','boulder','boundless','bramble',
  'branches','breathless','brighten','brittle','broken','brother','burden','burning','cadence','candle','canyon','captain','captive',
  'capture','castle','cavern','cedar','center','certain','chalice','chamber','channel','chapter','chorus','cinder','circle','city','clamor',
  'classic','clever','clover','cluster','color','column','comfort','common','compass','copper','coral','corner','cottage','courage','cradle',
  'creature','crescent','cricket','crimson','crystal','current','curtain','cypress','dagger','daisy','dancer','danger','darken','darling',
  'daughter','dazzle','distant','dolphin','dragon','dreamer','dreary','drizzle','drowsy','eagle','early','echo','ember','empty','endless',
  'evening','ever','fable','falcon','fallen','falling','famous','fancy','father','fathom','feather','fever','flicker','fleeting','flower',
  'flowing','flutter','forest','fortune','fountain','fragile','fragment','fragrant','freedom','frenzy','frosted','fury','future','gallant',
  'gallop','garden','garland','gather','gentle','giant','gleaming','glimmer','glisten','glitter','gloomy','glory','glowing','golden',
  'graceful','granite','grateful','gravel','grieving','harbor','harvest','haven','hazel','heather','heaven','heavy','herald','hermit',
  'hero','hidden','hollow','holy','honey','honor','humble','hundred','hunger','hunter','island','jasmine','jewel','journey','joyful',
  'justice','kindle','kindly','kingdom','lantern','laurel','leather','legend','leisure','letter','lightning','lilac','lily','linger','lion',
  'liquid','listen','little','lively','lonely','longing','lotus','lovely','lover','lucid','lunar','luster','lyric','magic','maiden','many',
  'maple','marble','marvel','master','meadow','mellow','mercy','merry','metal','meter','metric','middle','midnight','mighty','mirror',
  'misty','modern','moment','monarch','morning','mortal','mother','motion','mountain','mournful','murmur','music','myrtle','mystic',
  'narrow','nation','nature','nectar','needle','neighbor','never','nimble','noble','northern','nothing','novel','ocean','olive','omen',
  'onward','opal','open','orange','orbit','orchard','orchid','order','orphan','over','palace','paper','pardon','passage','pasture',
  'pathway','patient','pattern','peaceful','pebble','pendant','pensive','people','petal','phantom','phoenix','picture','pilgrim','pillar',
  'pillow','placid','planet','pleasant','pleasure','plenty','poem','poet','poison','polar','ponder','poplar','poppy','portal','portrait',
  'potion','powder','power','prairie','precious','prelude','presence','pretty','primal','princess','prism','prison','promise','proper',
  'prophet','proverb','purple','purpose','quiet','quiver','quarry','quarter','rabbit','rainbow','ramble','random','ranger','rapid','rapture',
  'raven','reader','ready','reason','reckon','refuge','regal','region','relic','remnant','rhythm','ribbon','riddle','rider','ripple',
  'rising','rival','river','robin','rocket','rolling','ruby','rudder','ruin','ruler','rumble','rumor','runner','russet','rustle','sacred',
  'saddle','saffron','sandal','sapphire','satin','savage','savor','scarlet','scatter','scepter','scholar','sculpture','season','second',
  'secret','seldom','sentence','sentry','seraph','sermon','serpent','servant','service','seven','shadow','shallow','shelter','shepherd',
  'shimmer','shining','shiver','shoulder','shower','shudder','signal','silence','silent','silken','silver','simple','singer','single',
  'siren','sister','slender','slumber','smolder','sober','solace','solar','soldier','solemn','solid','somber','sonnet','sorrow','sorry',
  'southern','sovereign','sparkle','sparrow','specter','spectrum','spider','spiral','spirit','splendid','splendor','splinter','spoken',
  'sprinkle','squirrel','stable','stallion','standard','stanza','starling','starry','stately','statue','steady','steeple','stellar',
  'sterling','stillness','story','stranger','streamer','strident','structure','struggle','stubborn','student','study','stumble','subtle',
  'sudden','suffer','sullen','summer','summit','summon','supper','supple','surface','swallow','symbol','system','table','tablet','talent',
  'talon','tangle','taper','target','tarnish','tavern','tawny','teacher','temper','tempest','temple','tempo','tender','tendril','tenor',
  'tension','terrace','terror','tether','texture','thicket','thistle','thousand','threshold','thunder','tiger','timber','timeless','timid',
  'tinder','tingle','tinsel','tiny','tiptoe','tireless','tissue','titan','title','token','topaz','topic','torrent','total','totem','tower',
  'tranquil','travel','treasure','treaty','treble','trellis','tremble','tremor','tribute','trickle','trident','trifle','trigger','triumph',
  'trochee','trophy','tropic','trouble','truant','trumpet','twilight','twinkle','tyrant','umber','under','union','unit','upward','urgent',
  'utter','vacant','valley','valor','value','vanish','vapor','velvet','venom','venture','verdant','verdict','vernal','vessel','vestige',
  'vibrant','victor','vigil','vigor','village','villain','vintage','viper','virtue','visage','vision','visit','vista','vital','vivid',
  'vocal','volume','vortex','vowel','voyage','waken','walnut','wander','warble','warden','warning','water','waver','weary','weather',
  'weaver','welcome','western','whether','whisper','whistle','whither','wicked','widow','willow','window','windy','winner','winter',
  'wintry','wisdom','wistful','wither','witness','wizard','woman','wonder','wondrous','wooden','woodland','worry','worship','worthy',
  'wretched','wrinkle','writer','yarrow','yearning','yellow','yonder','youthful','zealous','zenith','zephyr','zero','zither',
  'heartbreak','heartache','football','rainfall','moonlight','sunlight','starlight','daybreak','nightfall','earthquake','shipwreck',
  'landslide','wildfire','blackbird','bluebird','songbird','courtyard','graveyard','vineyard','stonewall','downpour','homesick',
  'whirlwind','lighthouse','snowstorm','rainstorm','coastline','skyline','shoreline','lifeline','handshake','sunset','sunrise','handmade',
  'worldwide','lifelong','frostbite','starstruck','spellbound','snowdrift','snowfall','snowflake','sunbeam','sunshine','seashore',
  'seashell','sweetheart','quicksand','springtime','driftwood','rosewood','windswept',
  'elephant','poetry','merrily','melody','harmony','memory','mystery','history','victory','century','symphony','canopy','tapestry',
  'labyrinth','nightingale','daffodil','marigold','lavender','cinnamon','juniper','sycamore','emerald','amethyst','ivory','ebony',
  'silvery','shimmering','glimmering','whispering','murmuring','wandering','wondering','lingering','fluttering','glittering','flickering',
  'quivering','shivering','slumbering','thundering','blossoming','darkening','deepening','brightening','vanishing','delicate','desolate',
  'desperate','passionate','fortunate','infinite','intimate','ultimate','temperate','curious','luminous','fabulous','marvelous','perilous',
  'ravenous','cavernous','ominous','vigorous','glamorous','numerous','lyrical','mystical','mythical','whimsical','musical','magical',
  'classical','tropical','solitude','gratitude','multitude','magnitude','altitude','fortitude','quietude','universe','wilderness',
  'tenderness','bitterness','emptiness','loneliness','loveliness','weariness','happiness','shadowy','willowy','feathery','watery',
  'festival','carnival','citadel','sentinel','madrigal','pedestal','miracle','oracle','pinnacle','chronicle','spectacle','icicle',
  'syllable','parable','terrible','visible','sensible','tangible','possible','pendulum','requiem','mercury','gallery','revelry','chivalry',
  'alchemy','balcony','colony','elegy','energy','tragedy','comedy','remedy','rhapsody','prosody','majesty','liberty','clarity','gravity',
  'brevity','royalty','ecstasy','fantasy','legacy','prophecy','radiance','radiant','elegance','reverence','innocence','eloquence',
  'evidence','providence','beautiful','bountiful','merciful','plentiful','wonderful','sorrowful','colorful','powerful','yesterday',
  'holiday','lullaby','butterfly','dragonfly','firefly','hummingbird','albatross','cardinal','oriole','chrysalis','hyacinth','rosemary',
  'suddenly','quietly','silently','tenderly','eagerly','heavily','happily','lovingly','wearily','every','different',
  'intervene','understand','underneath','comprehend','contradict','correspond','entertain','evermore','nevermore','guarantee','incomplete',
  'incorrect','indirect','indistinct','interfere','interrupt','introduce','masquerade','millionaire','mountaineer','overcome','overdue',
  'overflow','overgrown','overhear','overlap','overlook','overnight','override','overrun','oversee','overtake','overthrow','overturn',
  'pioneer','reappear','rearrange','recommend','reconstruct','recreate','reinforce','reinvent','reminisce','represent','reproduce',
  'resurrect','serenade','silhouette','souvenir','submarine','supersede','tambourine','unafraid','unannounced','unashamed','unaware',
  'unconcerned','undefined','undergo','underline','undermine','underscore','undertake','undeserved','undisguised','undisturbed',
  'unexplained','unexplored','unfulfilled','uninspired','unobserved','unopposed','unprepared','unresolved','unrestrained','unrevealed',
  'unsurpassed','violin','volunteer','cavalcade','colonnade','escapade','lemonade','promenade','buccaneer','engineer','musketeer',
  'sonneteer','picturesque','pirouette','chandelier','cavalier','seventeen',
  'tomorrow','remember','september','october','november','december','forever','together','another','however','whenever','wherever',
  'whoever','whatever','awaken','abandon','accomplish','adventure','affection','almighty','already','amazing','ambition','angelic',
  'apparent','appearance','aroma','arrival','ascending','asunder','attention','autumnal','awareness','beginning','believer','belonging',
  'beloved','bewitching','canary','cathedral','celestial','chaotic','chimera','cicada','colossal','commander','companion','compassion',
  'composer','composure','computer','conclusion','condition','conductor','confession','confusion','connection','contentment','courageous',
  'creation','creative','creator','crescendo','decision','decisive','defender','defiance','delightful','deliver','delusion','departure',
  'descending','description','desertion','despairing','destruction','determine','devotion','dilemma','dimension','diminish','direction',
  'disaster','discover','discretion','disorder','distinction','division','dominion','dramatic','ecstatic','elation','electric','eleven',
  'elixir','elusive','embellish','embody','emotion','enchanted','enchantment','encompass','encounter','endeavor','endurance','enduring',
  'enigma','enlighten','enormous','enrapture','ensemble','entangle','envision','equator','erratic','essential','establish','eternal',
  'euphoric','eventful','examine','example','exciting','existence','exotic','expansion','expensive','explosion','expression','exquisite',
  'extinguish','forbidden','foreboding','forgetful','forgotten','forgiving','forsaken','gigantic','horizon','hypnotic','idyllic',
  'illusion','imagine','immortal','impatient','impending','imperfect','important','impression','incessant','inferno','inhabit','inherit',
  'initial','inspiring','intrepid','intrinsic','invention','ironic','magenta','magnolia','majestic','metallic','momentum','museum',
  'nocturnal','nostalgic','oasis','occasion','opinion','organic','pagoda','palatial','pavilion','peculiar','perception','perfection',
  'performance','persistent','perspective','phonetic','piano','poetic','position','potential','precision','primeval','procession',
  'prolific','proportion','protection','quixotic','rebellion','recital','recover','redemption','reflection','refulgent','rehearsal',
  'relation','relentless','religion','reluctant','remainder','remembrance','reminder','renewal','repentance','republic','resemble',
  'resilient','resistance','resplendent','revival','romantic','salvation','savanna','secluded','sensation','sequoia','seraphic','sestina',
  'sierra','solution','sonata','soprano','staccato','surrender','survival','symphonic','syllabic','iambic','trochaic','dactylic','spondaic',
  'afternoon','evergreen','summertime','wintertime','candlelight','firelight','thunderbolt','thunderstorm','bittersweet','waterfall',
  'afterglow','aftermath','overcast','undertow','underworld','honeymoon','mockingbird','masterpiece','shadowland','wonderland','heartbroken',
  'melancholy','necessary','solitary','ordinary','momentary','legendary','visionary','sanctuary','dandelion','caterpillar','architecture',
  'literature','temperature','pentameter','tetrameter','hexameter','heptameter','octameter','monometer','ephemeral','ethereal','eternity',
  'infinity','serenity','tranquility','simplicity','oblivion','delirium','soliloquy','impossible','incredible','invisible','invincible',
  'magnificent','miraculous','mysterious','victorious','harmonious','melodious','astronomy','philosophy','mythology','illuminate',
  'reverberate','imagination','unbelievable','serendipity','constellation','inspiration','revelation','conversation','celebration',
  'meditation','transformation','destination','resurrection','panorama','kaleidoscope','nevertheless','everlasting','overwhelming',
  'understanding','unforgettable','extraordinary','supernatural',
  ...Object.keys(HETERONYM_POS),
]);

// Coarse morphological POS inference for the full 125k CMUdict
export function inferPosTags(word) {
  const tags = [];
  if (FUNCTION_WORDS.has(word)) tags.push('function');
  if (HETERONYM_POS[word]) {
    tags.push('heteronym');
    for (const k of Object.keys(HETERONYM_POS[word])) {
      if (!tags.includes(k)) tags.push(k);
    }
    return tags;
  }
  if (/(ly)$/.test(word) && word.length > 4 && !/(only|early|lovely|lonely|holy|lily|belly|folly|jolly|rally|valley|alley)$/.test(word)) {
    tags.push('adv');
  }
  if (/(tion|sion|ment|ness|ity|ety|ism|ist|ance|ence|ship|hood|dom|tude|logy|graphy|cracy|ery|ory|ary)$/.test(word)) {
    tags.push('noun');
  }
  if (/(ous|ful|less|ive|able|ible|ical|ic|ish|ary|ory|al|ent|ant|y)$/.test(word) && word.length > 3) {
    tags.push('adj');
  }
  if (/(ify|ize|ise|ate|ing|ed)$/.test(word) && word.length > 4) {
    tags.push('verb');
  }
  if (tags.length === 0) {
    tags.push('noun', 'verb');
  }
  return tags;
}

/**
 * Parse an ARPABET phoneme string into stress digits, rhyme key, and assonance key.
 * E.g. "S AH1 M ER0 Z" -> { stress: "10", rhymeKey: "AH M ER Z", assonanceKey: "AH:Z" }
 */
export function analyzeArpabet(arpabetStr) {
  const phones = arpabetStr.split(' ');
  const stressDigits = [];
  let lastPrimaryIdx = -1;
  let lastSecondaryIdx = -1;
  let lastVowelIdx = -1;

  for (let i = 0; i < phones.length; i++) {
    const p = phones[i];
    const lastCh = p[p.length - 1];
    if (lastCh === '0' || lastCh === '1' || lastCh === '2') {
      stressDigits.push(Number(lastCh));
      lastVowelIdx = i;
      if (lastCh === '1') lastPrimaryIdx = i;
      else if (lastCh === '2') lastSecondaryIdx = i;
    }
  }

  const anchor = lastPrimaryIdx !== -1 ? lastPrimaryIdx : lastSecondaryIdx !== -1 ? lastSecondaryIdx : lastVowelIdx;
  let rhymeKey = '';
  let assonanceKey = '';
  let finalRhymeKey = '';
  if (anchor !== -1) {
    const tail = phones.slice(anchor).map((p) => p.replace(/[012]$/, ''));
    rhymeKey = tail.join(' ');
    const nucleus = tail[0];
    const codaLast = tail.length > 1 ? tail[tail.length - 1] : 'OPEN';
    assonanceKey = `${nucleus}:${codaLast}`;
  }
  if (lastVowelIdx !== -1) {
    finalRhymeKey = phones
      .slice(lastVowelIdx)
      .map((p) => p.replace(/[012]$/, ''))
      .join(' ');
  }

  const firstPhone = phones[0] ? phones[0].replace(/[012]$/, '') : '';
  const startsWithVowel = Boolean(phones[0] && /[012]$/.test(phones[0]));
  const endsWithVowel = Boolean(phones.length && /[012]$/.test(phones[phones.length - 1]));

  return {
    arpabet: arpabetStr,
    phones,
    stress: stressDigits.join(''),
    stressArray: stressDigits,
    syllablesCount: stressDigits.length || 1,
    rhymeKey,
    assonanceKey,
    finalRhymeKey,
    firstPhone,
    startsWithVowel,
    endsWithVowel,
  };
}

/**
 * Splits a written English word into orthographic syllables aligned as closely
 * as possible to the known phonological syllable count `targetCount`.
 */
export function splitOrthographicSyllables(rawWord, targetCount) {
  if (!rawWord) return [''];
  if (targetCount <= 1) return [rawWord];

  // Handle hyphenated words directly
  if (rawWord.includes('-')) {
    const parts = rawWord.split('-').filter(Boolean);
    if (parts.length === targetCount) return parts;
  }

  const lower = rawWord.toLowerCase();
  const vowels = 'aeiouy';

  // Find vowel nuclei in spelling
  const nuclei = [];
  let i = 0;
  while (i < lower.length) {
    if (vowels.includes(lower[i])) {
      const start = i;
      while (i < lower.length && vowels.includes(lower[i])) i++;
      const seq = lower.slice(start, i);
      // Split likely hiatus pairs if we need more nuclei
      const isHiatus =
        seq.length === 2 &&
        /^(ia|io|iu|eo|ua|uo|oe|ae|ui|ie|ea)$/.test(seq) &&
        !(seq === 'io' && /(tion|sion|cion|cious|tious)$/.test(lower)) &&
        !(seq === 'ea' && !/(crea|idea|ocea|thea|area|real|react)/.test(lower)) &&
        !(seq === 'ie' && !/(quie|scie|socie|varie|anxie|pie|orie|clie)/.test(lower)) &&
        !(seq === 'ui' && !/(qui|flui|rui|drui|intui|genui)/.test(lower));
      if (isHiatus) {
        nuclei.push({ start, end: start + 1 });
        nuclei.push({ start: start + 1, end: i });
      } else {
        nuclei.push({ start, end: i });
      }
    } else {
      i++;
    }
  }

  // Drop silent trailing -e (unless syllabic -le) if we have more nuclei than targetCount
  if (nuclei.length > targetCount) {
    const last = nuclei[nuclei.length - 1];
    if (last.start === lower.length - 1 && lower[lower.length - 1] === 'e') {
      const prev = lower[lower.length - 2] || '';
      const prev2 = lower[lower.length - 3] || '';
      if (!(prev === 'l' && !vowels.includes(prev2))) {
        nuclei.pop();
      }
    }
  }
  // Drop silent -ed / -es if still above targetCount
  if (nuclei.length > targetCount && (lower.endsWith('ed') || lower.endsWith('es'))) {
    const last = nuclei[nuclei.length - 1];
    if (last.start === lower.length - 2) nuclei.pop();
  }

  // If nuclei count still exceeds targetCount, merge closest adjacent nuclei
  while (nuclei.length > targetCount) {
    let bestIdx = 0;
    let bestGap = Infinity;
    for (let k = 0; k < nuclei.length - 1; k++) {
      const gap = nuclei[k + 1].start - nuclei[k].end;
      if (gap < bestGap) {
        bestGap = gap;
        bestIdx = k;
      }
    }
    nuclei[bestIdx].end = nuclei[bestIdx + 1].end;
    nuclei.splice(bestIdx + 1, 1);
  }

  // If nuclei count is less than targetCount (e.g. syllabic consonant like "rhythm" or hiatus digraph like "fire"), split longest vowel cluster or longest span
  while (nuclei.length < targetCount) {
    let splitDone = false;
    for (let k = 0; k < nuclei.length; k++) {
      if (nuclei[k].end - nuclei[k].start >= 2) {
        const mid = nuclei[k].start + 1;
        const origEnd = nuclei[k].end;
        nuclei[k].end = mid;
        nuclei.splice(k + 1, 0, { start: mid, end: origEnd });
        splitDone = true;
        break;
      }
    }
    if (!splitDone) {
      // Split near end (e.g. r-hythm -> rhy-thm, fi-re, pow-er)
      const tailPos = Math.max(1, lower.length - 2);
      nuclei.push({ start: tailPos, end: lower.length });
      nuclei.sort((a, b) => a.start - b.start);
      if (nuclei.length > targetCount) break;
    }
  }

  const onsets = new Set([
    'bl', 'br', 'ch', 'cl', 'cr', 'dr', 'fl', 'fr', 'gh', 'gl', 'gr', 'ph', 'pl', 'pr',
    'sc', 'sh', 'sk', 'sl', 'sm', 'sn', 'sp', 'st', 'sw', 'th', 'tr', 'tw', 'wh', 'wr',
  ]);
  const splits = [0];
  for (let c = 0; c < nuclei.length - 1; c++) {
    const gapStart = nuclei[c].end;
    const gapEnd = nuclei[c + 1].start;
    const gapLen = gapEnd - gapStart;
    if (gapLen <= 1) {
      splits.push(gapStart);
    } else {
      const pair = lower.slice(gapEnd - 2, gapEnd);
      if (onsets.has(pair)) splits.push(gapEnd - 2);
      else splits.push(gapStart + 1);
    }
  }
  splits.push(rawWord.length);

  const out = [];
  for (let s = 0; s < splits.length - 1; s++) {
    const piece = rawWord.slice(splits[s], s === splits.length - 2 ? rawWord.length : splits[s + 1]);
    if (piece) out.push(piece);
  }

  // Guarantee exact length == targetCount
  if (out.length === targetCount) return out;
  // Proportional character fallback (rare edge case)
  const fallback = [];
  const step = rawWord.length / targetCount;
  for (let k = 0; k < targetCount; k++) {
    const a = Math.round(k * step);
    const b = k === targetCount - 1 ? rawWord.length : Math.round((k + 1) * step);
    fallback.push(rawWord.slice(a, Math.max(a + 1, b)) || rawWord[rawWord.length - 1]);
  }
  return fallback;
}

/**
 * Rule-based Grapheme-to-Phoneme (G2P) fallback for Out-of-Vocabulary (OOV) words.
 * Estimates orthographic syllables, Chomsky-Halle stress (0/1/2), and approximate ARPABET.
 */
export function g2pFallback(rawWord) {
  const clean = rawWord.toLowerCase().replace(/[^a-z']/g, '');
  const noApos = clean.replace(/'/g, '');
  if (!noApos) {
    return {
      arpabet: 'AH0',
      phones: ['AH0'],
      stress: '0',
      stressArray: [0],
      syllablesCount: 1,
      syllables: [rawWord],
      rhymeKey: 'AH',
      assonanceKey: 'AH:OPEN',
      firstPhone: 'AH',
      startsWithVowel: true,
      endsWithVowel: true,
      posTag: null,
    };
  }

  // Count orthographic syllables
  const vowels = 'aeiouy';
  let count = 0;
  let prevV = false;
  for (let i = 0; i < noApos.length; i++) {
    const isV = vowels.includes(noApos[i]);
    if (isV && !prevV) count++;
    prevV = isV;
  }
  // Adjust silent -e, -ed, -es, syllabic -le, hiatus
  if (noApos.length > 2 && noApos.endsWith('e') && !noApos.endsWith('le')) count--;
  if (noApos.endsWith('le') && noApos.length > 2 && vowels.includes(noApos[noApos.length - 3])) count--;
  if (noApos.endsWith('ed') && noApos.length > 3 && !/[td]ed$/.test(noApos)) count--;
  if (noApos.endsWith('es') && noApos.length > 3 && !/(s|x|z|ch|sh|c|g)es$/.test(noApos)) count--;
  if (/(ia|io|eo|ua|uo)/.test(noApos) && !/(tion|sion|cious|tious|tial|cial)$/.test(noApos)) count++;
  const sylCount = Math.max(1, count);

  const syllables = splitOrthographicSyllables(rawWord, sylCount);

  // Chomsky-Halle / English morphological stress prediction
  const stressArray = new Array(sylCount).fill(0);
  let primary = 0;
  if (sylCount === 1) {
    primary = FUNCTION_WORDS.has(noApos) ? -1 : 0;
  } else if (/(ee|eer|ese|esque|ette|ique|oon|ade|aire|eur|self|selves)$/.test(noApos)) {
    primary = sylCount - 1;
  } else if (/(tion|sion|cion|ic|ics|ian|ious|eous|ial|ual|osis|itis)$/.test(noApos)) {
    primary = Math.max(0, sylCount - 2);
  } else if (/(ity|ety|ical|logy|graphy|meter|cracy|sophy|ify|ize|ise|ate|itude|acy|ency|ancy)$/.test(noApos) && sylCount >= 3) {
    primary = Math.max(0, sylCount - 3);
  } else if (sylCount === 2) {
    if (
      /^(a(?!ft|mb|nc|ng|ns|pp|pr|rb|rd|rr|sh|sp|ut)|be|de(?!s|v|ep)|re(?!a|b|c|d|g|l|m|n|v|st)|in|im|en|ex|con|com|dis|for(?!e)|per|pre|pro|sub|sur|un|up)/.test(noApos) &&
      !/(er|or|le|en|ing|ness|ful|less|ly|y|ow|et|el|on|an|al|ic|id|us|is)$/.test(noApos)
    ) {
      primary = 1;
    } else {
      primary = 0;
    }
  } else if (sylCount >= 3) {
    if (/^(un|re|de|be|ex|im|in|en|con|com|dis|pre|pro|sub|per|ob|ad)/.test(noApos)) {
      primary = 1;
    } else {
      primary = 0;
    }
  }

  if (primary >= 0) {
    stressArray[primary] = 1;
    if (sylCount >= 4) {
      if (primary >= 2) stressArray[primary - 2] = 2;
      if (primary + 2 < sylCount) stressArray[primary + 2] = 2;
    }
  }

  // Synthesize approximate ARPABET from each orthographic syllable
  const phones = [];
  const vowelMap = [
    [/^(ee|ea|ie)/, 'IY'],
    [/^(oo)/, 'UW'],
    [/^(ai|ay|ei|ey)/, 'EY'],
    [/^(oi|oy)/, 'OY'],
    [/^(ou|ow)/, 'AW'],
    [/^(au|aw)/, 'AO'],
    [/^(oa)/, 'OW'],
    [/^(ar)/, 'AA R'],
    [/^(er|ir|ur)/, 'ER'],
    [/^(or)/, 'AO R'],
    [/^a/, 'AE'],
    [/^e/, 'EH'],
    [/^i/, 'IH'],
    [/^o/, 'AA'],
    [/^u/, 'AH'],
    [/^y/, 'IY'],
  ];
  const consMap = {
    b: 'B', c: 'K', d: 'D', f: 'F', g: 'G', h: 'HH', j: 'JH', k: 'K', l: 'L', m: 'M',
    n: 'N', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', v: 'V', w: 'W', x: 'K S', z: 'Z',
  };

  syllables.forEach((syl, idx) => {
    const s = syl.toLowerCase().replace(/[^a-z]/g, '');
    const st = stressArray[idx];
    let emittedVowel = false;
    let p = 0;
    while (p < s.length) {
      const rest = s.slice(p);
      if (!emittedVowel && vowels.includes(s[p])) {
        let matched = 'AH';
        let adv = 1;
        for (const [re, ph] of vowelMap) {
          const m = rest.match(re);
          if (m) {
            matched = ph;
            adv = m[0].length;
            break;
          }
        }
        const parts = matched.split(' ');
        phones.push(`${parts[0]}${st}`);
        if (parts[1]) phones.push(parts[1]);
        emittedVowel = true;
        p += adv;
      } else if (rest.startsWith('ch')) {
        phones.push('CH');
        p += 2;
      } else if (rest.startsWith('sh')) {
        phones.push('SH');
        p += 2;
      } else if (rest.startsWith('th')) {
        phones.push('TH');
        p += 2;
      } else if (rest.startsWith('ng')) {
        phones.push('NG');
        p += 2;
      } else if (rest.startsWith('ph')) {
        phones.push('F');
        p += 2;
      } else {
        const mapped = consMap[s[p]];
        if (mapped) phones.push(...mapped.split(' '));
        p += 1;
      }
    }
    if (!emittedVowel) phones.push(`AH${st}`);
  });

  const analyzed = analyzeArpabet(phones.join(' '));
  return {
    ...analyzed,
    syllables,
    posTag: null,
  };
}

// ============================================================================
// SINGLETON IN-MEMORY CMUDICT INDEX
// ============================================================================
let _index = null;

export function getCmuIndex() {
  if (_index) return _index;

  const t0 = Date.now();
  const gz = fs.readFileSync(DATA_PATH);
  const text = zlib.gunzipSync(gz).toString('utf8');
  const lines = text.split('\n');

  const dict = new Map();
  const byStress = new Map();      // strict 0/1/2 stress -> [word]
  const byBinaryStress = new Map(); // secondary=1 stress -> [word]
  const byRhyme = new Map();       // rhymeKey -> [word]
  const byAssonance = new Map();   // assonanceKey -> [word]
  let totalPronunciations = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const tab = line.indexOf('\t');
    if (tab === -1) continue;

    const word = line.slice(0, tab);
    const rawVariants = line.slice(tab + 1).split('|');
    const hetSpec = HETERONYM_POS[word];
    const isCommon = COMMON_WORDS.has(word);

    const parsedVariants = rawVariants.map((arp) => {
      totalPronunciations++;
      const a = analyzeArpabet(arp);
      let posTag = null;
      if (hetSpec) {
        for (const [pos, pat] of Object.entries(hetSpec)) {
          if (a.stress === pat || a.stress.replace(/2/g, '1') === pat) {
            posTag = pos;
            break;
          }
        }
      }
      return { ...a, posTag };
    });

    // If word is a known heteronym, make sure noun & verb stress variants both exist & are tagged cleanly
    if (hetSpec) {
      const seenStresses = new Set(parsedVariants.map((v) => v.stress));
      for (const [pos, pat] of Object.entries(hetSpec)) {
        if (!seenStresses.has(pat) && parsedVariants.length > 0) {
          // Synthesize alternate stress variant from base phones
          let vIdx = 0;
          const newPhones = parsedVariants[0].phones.map((ph) => {
            if (/[012]$/.test(ph)) {
              const bit = pat[vIdx] ?? '0';
              vIdx++;
              return ph.slice(0, -1) + bit;
            }
            return ph;
          });
          const extra = analyzeArpabet(newPhones.join(' '));
          parsedVariants.push({ ...extra, posTag: pos });
          seenStresses.add(pat);
        }
      }
    }

    const entry = {
      word,
      isCommon,
      isFunction: FUNCTION_WORDS.has(word),
      isHeteronym: Boolean(hetSpec),
      variants: parsedVariants,
    };
    dict.set(word, entry);

    // Index primary + distinct variants for O(1) search
    const seenS = new Set();
    const seenB = new Set();
    const seenR = new Set();
    const seenA = new Set();
    for (const v of parsedVariants) {
      if (v.stress && !seenS.has(v.stress)) {
        seenS.add(v.stress);
        let arr = byStress.get(v.stress);
        if (!arr) { arr = []; byStress.set(v.stress, arr); }
        arr.push(word);
      }
      const binSoft = v.stress.replace(/2/g, '0');
      const binHard = v.stress.replace(/2/g, '1');
      for (const bin of [binSoft, binHard]) {
        if (bin && !seenB.has(bin)) {
          seenB.add(bin);
          let arr = byBinaryStress.get(bin);
          if (!arr) { arr = []; byBinaryStress.set(bin, arr); }
          arr.push(word);
        }
      }
      if (v.rhymeKey && !seenR.has(v.rhymeKey)) {
        seenR.add(v.rhymeKey);
        let arr = byRhyme.get(v.rhymeKey);
        if (!arr) { arr = []; byRhyme.set(v.rhymeKey, arr); }
        arr.push(word);
      }
      if (v.assonanceKey && !seenA.has(v.assonanceKey)) {
        seenA.add(v.assonanceKey);
        let arr = byAssonance.get(v.assonanceKey);
        if (!arr) { arr = []; byAssonance.set(v.assonanceKey, arr); }
        arr.push(word);
      }
    }
  }

  // Sort indexed word lists so common/poetic words surface first
  const sortCommonFirst = (arr) => {
    arr.sort((a, b) => {
      const ca = COMMON_WORDS.has(a) ? 0 : 1;
      const cb = COMMON_WORDS.has(b) ? 0 : 1;
      if (ca !== cb) return ca - cb;
      if (a.length !== b.length) return a.length - b.length;
      return a.localeCompare(b);
    });
  };
  for (const arr of byStress.values()) sortCommonFirst(arr);
  for (const arr of byBinaryStress.values()) sortCommonFirst(arr);
  for (const arr of byRhyme.values()) sortCommonFirst(arr);
  for (const arr of byAssonance.values()) sortCommonFirst(arr);

  const loadMs = Date.now() - t0;
  _index = {
    dict,
    byStress,
    byBinaryStress,
    byRhyme,
    byAssonance,
    stats: {
      uniqueWords: dict.size,
      totalPronunciations,
      stressPatterns: byStress.size,
      rhymeClasses: byRhyme.size,
      heteronyms: Object.keys(HETERONYM_POS).length,
      loadMs,
    },
  };
  return _index;
}

/**
 * Look up a single word token in CMUdict (with possessive/archaic contraction
 * support + G2P fallback) and select the best variant given the preceding word.
 */
export function resolveWord(rawWord, prevCleanWord = '') {
  const idx = getCmuIndex();
  const clean = rawWord.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
  const isFunc = FUNCTION_WORDS.has(clean);

  // Helper to build final variant objects with aligned orthographic syllables
  const attachSyllables = (variants, displayWord) =>
    variants.map((v) => ({
      ...v,
      syllables: splitOrthographicSyllables(displayWord, v.syllablesCount),
    }));

  // 1. Direct CMUdict lookup
  if (idx.dict.has(clean)) {
    const entry = idx.dict.get(clean);
    let variants = entry.variants.map((v) => {
      // Unstressed default for monosyllabic function words (CMUdict often gives them stress 1 in isolation)
      if (isFunc && v.syllablesCount === 1 && v.stress === '1') {
        return {
          ...v,
          stress: '0',
          stressArray: [0],
        };
      }
      return v;
    });

    // Context-aware heteronym POS selection
    let recommendedVariant = 0;
    let disambiguationNote = null;
    if (entry.isHeteronym && variants.length > 1) {
      let desiredPos = null;
      if (NOUN_PRECEDERS.has(prevCleanWord)) desiredPos = 'noun';
      else if (VERB_PRECEDERS.has(prevCleanWord)) desiredPos = 'verb';
      if (desiredPos) {
        const hitIdx = variants.findIndex((v) => v.posTag === desiredPos);
        if (hitIdx !== -1) {
          recommendedVariant = hitIdx;
          disambiguationNote = `POS context ("${prevCleanWord} ${clean}") -> ${desiredPos.toUpperCase()}`;
        }
      }
    }

    return {
      word: rawWord,
      clean,
      source: 'cmudict',
      isFunc,
      isHeteronym: entry.isHeteronym,
      recommendedVariant,
      disambiguationNote,
      variants: attachSyllables(variants, rawWord),
    };
  }

  // 2. Archaic poetic contractions (ow'st, wander'st, grow'st, heav'n, ev'ry, flow'r, 'tis, o'er)
  if (clean.includes("'")) {
    const archaicFixes = {
      "o'er": 'AO0 R',
      "e'er": 'EH1 R',
      "ne'er": 'N EH1 R',
      "'tis": 'T IH0 Z',
      "'twas": 'T W AH0 Z',
      "heav'n": 'HH EH1 V N',
      "ev'ry": 'EH1 V R IY0',
      "flow'r": 'F L AW1 R',
      "ow'st": 'OW1 S T',
      "grow'st": 'G R OW1 S T',
      "wander'st": 'W AA1 N D ER0 S T',
      "know'st": 'N OW1 S T',
      "lov'st": 'L AH1 V S T',
    };
    if (archaicFixes[clean]) {
      const a = analyzeArpabet(archaicFixes[clean]);
      return {
        word: rawWord,
        clean,
        source: 'cmudict',
        isFunc,
        isHeteronym: false,
        recommendedVariant: 0,
        disambiguationNote: 'Poetic contraction / syncope',
        variants: [{ ...a, posTag: null, syllables: splitOrthographicSyllables(rawWord, a.syllablesCount) }],
      };
    }

    // Possessive 's lookup if not directly in CMUdict
    if (clean.endsWith("'s")) {
      const stem = clean.slice(0, -2);
      if (idx.dict.has(stem)) {
        const base = idx.dict.get(stem).variants[0];
        const sibilant = /(S|Z|SH|ZH|CH|JH)$/.test(base.phones[base.phones.length - 1]);
        const newPhones = sibilant ? [...base.phones, 'IH0', 'Z'] : [...base.phones, 'Z'];
        const a = analyzeArpabet(newPhones.join(' '));
        return {
          word: rawWord,
          clean,
          source: 'cmudict',
          isFunc: false,
          isHeteronym: false,
          recommendedVariant: 0,
          disambiguationNote: null,
          variants: [{ ...a, posTag: 'noun', syllables: splitOrthographicSyllables(rawWord, a.syllablesCount) }],
        };
      }
    }
  }

  // 3. Hyphenated compound (e.g., "day-labor", "self-made") -> join parts from CMUdict
  if (clean.includes('-')) {
    const parts = rawWord.split('-').filter(Boolean);
    if (parts.length >= 2) {
      const resolvedParts = parts.map((p) => resolveWord(p, ''));
      const combinedPhones = resolvedParts.flatMap((rp) => rp.variants[0].phones);
      const combinedSyls = resolvedParts.flatMap((rp) => rp.variants[0].syllables);
      const a = analyzeArpabet(combinedPhones.join(' '));
      return {
        word: rawWord,
        clean,
        source: resolvedParts.every((rp) => rp.source === 'cmudict') ? 'cmudict' : 'g2p',
        isFunc: false,
        isHeteronym: false,
        recommendedVariant: 0,
        disambiguationNote: null,
        variants: [{ ...a, posTag: null, syllables: combinedSyls }],
      };
    }
  }

  // 4. Rule-based G2P fallback for out-of-vocabulary words
  const fallback = g2pFallback(rawWord);
  return {
    word: rawWord,
    clean,
    source: 'g2p',
    isFunc,
    isHeteronym: false,
    recommendedVariant: 0,
    disambiguationNote: 'Rule-based G2P fallback (OOV)',
    variants: [fallback],
  };
}
