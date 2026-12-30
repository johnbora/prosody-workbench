import { scanPoem } from '../lib/prosody.mjs';

export async function POST(request) {
  try {
    const body = await request.json();
    const text = typeof body?.text === 'string' ? body.text : '';
    const result = scanPoem(text, {
      targetMeter: typeof body?.targetMeter === 'string' ? body.targetMeter : 'auto',
      manualStress: body?.manualStress && typeof body.manualStress === 'object' ? body.manualStress : {},
      variantChoice: body?.variantChoice && typeof body.variantChoice === 'object' ? body.variantChoice : {},
      manualCaesura: Array.isArray(body?.manualCaesura) ? body.manualCaesura : [],
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err?.message || 'Failed to scan verse' }, { status: 400 });
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  const text = url.searchParams.get('text') || '';
  const targetMeter = url.searchParams.get('targetMeter') || 'auto';
  return Response.json(scanPoem(text, { targetMeter }));
}
