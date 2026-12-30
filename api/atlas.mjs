import { FEET, LINE_LENGTHS, PRESETS } from '../lib/meters.mjs';
import { getCmuIndex } from '../lib/cmu.mjs';

export async function GET() {
  const { stats } = getCmuIndex();
  return Response.json({
    feet: FEET,
    lineLengths: LINE_LENGTHS,
    presets: PRESETS,
    stats,
  });
}
