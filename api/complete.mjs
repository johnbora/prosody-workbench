import { completeLine } from '../lib/prosody.mjs';

export async function POST(request) {
  try {
    const body = await request.json();
    const result = completeLine({
      line: typeof body?.line === 'string' ? body.line : '',
      targetMeter: typeof body?.targetMeter === 'string' ? body.targetMeter : 'iamb:5',
      rhymeWith: typeof body?.rhymeWith === 'string' ? body.rhymeWith : '',
      limit: body?.limit ? Number(body.limit) : 24,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err?.message || 'Line completion failed' }, { status: 400 });
  }
}
