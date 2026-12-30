import { getCmuIndex } from '../lib/cmu.mjs';

export async function GET() {
  const { stats } = getCmuIndex();
  return Response.json({ ok: true, stats });
}
