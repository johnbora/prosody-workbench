import { searchDictionary } from '../lib/prosody.mjs';

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const sp = url.searchParams;
    const result = searchDictionary({
      pattern: sp.get('pattern') || '',
      syllables: sp.get('syllables') ? Number(sp.get('syllables')) : 0,
      pos: sp.get('pos') || '',
      rhyme: sp.get('rhyme') || '',
      like: sp.get('like') || '',
      q: sp.get('q') || '',
      substring: sp.get('substring') === '1' || sp.get('substring') === 'true',
      slant: sp.get('slant') === '1' || sp.get('slant') === 'true',
      commonOnly: sp.get('commonOnly') === '1' || sp.get('commonOnly') === 'true',
      limit: sp.get('limit') ? Number(sp.get('limit')) : 60,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err?.message || 'Search failed' }, { status: 400 });
  }
}
