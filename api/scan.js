import { handle } from '../server/core.js'
// Edge, not Node: Vercel's regular servers in Asia often cannot open connections to mainland China.
export const config = { runtime: 'edge', regions: ['sin1', 'hnd1'] }
export default req => handle(req)
