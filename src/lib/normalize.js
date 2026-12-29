// Turns whatever the model returned into a safe, predictable shape.
import { validDate, types } from './logic.js'

const s = (v, n = 200) => v == null || typeof v === 'object' ? '' : String(v).trim().slice(0, n)
export function normalize(j) {
  const flag = f => /^(high|h|↑|偏高)$/i.test(f) ? 'high' : /^(low|l|↓|偏低)$/i.test(f) ? 'low' : f && !/^(normal|正常|-)$/i.test(f) ? 'abnormal' : ''
  return {
    category: types[j.category] ? j.category : 'other', title: s(j.title, 120), date: validDate(s(j.examDate)) ? s(j.examDate) : '',
    hospital: [s(j.hospital, 80), s(j.department, 38)].filter(Boolean).join(' '), text: s(j.text, 60000), conclusion: s(j.conclusion, 5000), advice: s(j.advice, 3000),
    items: (Array.isArray(j.items) ? j.items : []).slice(0, 300).map(i => ({ name: s(i?.name, 80), code: s(i?.code, 20), value: s(i?.value, 80), unit: s(i?.unit, 30), range: s(i?.range, 80), flag: flag(s(i?.flag, 20)) })).filter(i => i.name),
    unclear: (Array.isArray(j.unclear) ? j.unclear : []).map(x => s(x)).filter(Boolean).slice(0, 10),
  }
}
