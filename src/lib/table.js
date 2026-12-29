// Turns recognised words and their positions into report text and lab rows.
import { clean, verify } from './logic.js'

const median = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0
const HEAD = { name: /^(检[验查测]项目|项目名称|项目|中文名称|分析项目)$/, code: /^(缩写|英文名?|英文对照|代号|简称)$/, value: /^(结果|检[验测查]结果|测定结果|测定值)$/, unit: /^(单位|结果单位)$/, range: /^(参考区间|参考范围|参考值|正常范围|正常值|生物参考区间|参考值范围)$/, seq: /^(序号|NO|No|№)\.?$/, flag: /^(提示|标志|标记|状态|异常提示)$/, method: /^(检[验测]方法|实验方法|方法|方法学)$/ }

/** Words → rows, straightening a tilted photo and dropping pale watermarks. */
export function layout(words) {
  const contrast = median(words.map(w => w.paper - w.ink))
  words = words.filter(w => w.paper - w.ink > contrast * .45)
  const flat = words.filter(w => Math.abs(w.angle) < .4), t = median(flat.map(w => w.angle)), c = Math.cos(t), s = Math.sin(t)
  const cells = flat.map(w => {
    const x = w.cx * c + w.cy * s, y = -w.cx * s + w.cy * c
    return { y, h: w.h, x0: x - w.w / 2, x1: x + w.w / 2, chars: w.chars.map(k => ({ ...k, x: x + k.u })) }
  }).sort((a, b) => a.y - b.y)
  const rows = []
  for (const k of cells) {
    const r = rows.findLast(r => Math.abs(r.y - k.y) < Math.min(k.h, r.h) * .42)
    if (r) { r.cells.push(k); r.y = median(r.cells.map(z => z.y)) } else rows.push({ y: k.y, h: k.h, cells: [k] })
  }
  for (const r of rows) r.cells.sort((a, b) => a.x0 - b.x0)
  return rows.sort((a, b) => a.y - b.y)
}
const str = chars => clean(chars.map(c => c.c).join(''))
const textOf = r => r.cells.map(c => str(c.chars)).join('  ')

function columns(row) {
  const cols = []
  for (const cell of row.cells) {
    const t = str(cell.chars).replace(/\s/g, ''), kind = Object.keys(HEAD).find(k => HEAD[k].test(t))
    if (kind) cols.push({ kind, x0: cell.x0, x1: cell.x1 })
  }
  return cols.some(c => c.kind === 'name') && cols.some(c => c.kind === 'value') ? cols : null
}

// Where one box runs across two columns ("联合检测0.23", "阴性(-) COI"), cut it at the heading.
function pieces(cell, cols, h) {
  const cuts = new Set([0])
  for (const c of cols) {
    if (cell.x0 > c.x0 - h * .6 || cell.x1 < c.x0 + h * .6) continue
    let best = -1, gap = h * 1.6
    for (let i = 1; i < cell.chars.length; i++) {
      const a = cell.chars[i - 1].c, b = cell.chars[i].c, d = Math.abs(cell.chars[i].x - h * .3 - c.x0)
      const edge = a === ' ' || (/[\u3400-\u9fff)）]/.test(a) && /[\d<>≤≥＜＞]/.test(b)) || (/[\u3400-\u9fff)）]/.test(a) && /[A-Za-zμ%]/.test(b) && c.kind === 'unit')
      if (edge && d < gap) { gap = d; best = i }
    }
    if (best > 0) cuts.add(best)
  }
  const at = [...cuts].sort((a, b) => a - b)
  return at.map((a, i) => cell.chars.slice(a, at[i + 1])).filter(p => str(p)).map((p, i) => ({ chars: p, x0: i || !cell.chars.length ? p[0].x - h * .3 : cell.x0, x1: p.at(-1).x + h * .3 }))
}

function place(p, cols, h) {
  let hit = null, most = 0
  for (const c of cols) { const o = Math.min(p.x1, c.x1) - Math.max(p.x0, c.x0); if (o > most) { most = o; hit = c } }
  const left = cols.filter(c => c.x0 <= p.x0 + h * .7).at(-1)
  if (!hit) return left
  return left && Math.abs(left.x0 - p.x0) < h * 1.2 ? left : hit
}

const end = /^(检[验查]结论|结论|诊断|临床诊断|提示[:：]|建议|检测仪器|检验者|审核者|报告者|申请时间|采样时间|接收时间|报告时间|备注|注\d?[:：]|地址|声明|本报告)/

export function labRows(rows) {
  const out = []
  let groups = null
  for (const row of rows) {
    const head = columns(row)
    if (head) {
      groups = []   // a sheet printed in two halves repeats its headings
      for (const c of head) { const g = groups.at(-1); if (!g || g.some(x => x.kind === c.kind)) groups.push([c]); else g.push(c) }
      groups = groups.filter(g => g.some(c => c.kind === 'name') && g.some(c => c.kind === 'value'))
      groups.last = []
      continue
    }
    if (!groups) continue
    if (end.test(textOf(row).trim())) { groups = null; continue }
    const all = groups.flat(), got = groups.map(() => ({}))
    for (const cell of row.cells) for (const p of pieces(cell, all, row.h)) {
      const c = place(p, all, row.h)
      const gi = c ? groups.findIndex(g => g.includes(c)) : 0
      let kind = c?.kind || 'seq'
      const name = groups[gi].find(x => x.kind === 'name'), t = str(p.chars)
      if (kind === 'seq' && !/^\d{1,3}$/.test(t)) kind = p.x0 > name.x0 - row.h ? 'name' : 'code'
      ;(got[gi][kind] ||= []).push(...(got[gi][kind] ? [{ c: ' ', p: 1 }] : []), ...p.chars)
    }
    got.forEach((g, gi) => {
      const v = k => g[k] ? str(g[k]) : ''
      let code = v('code').replace(/^\d{1,2}\s+/, ''), name = v('name').replace(/^[★☆*※▲△\s]+/, ''), value = v('value')
      if (!name && !value) { const l = groups.last[gi]; if (l && code && !v('unit') && !v('range')) l.code = (l.code + ' ' + code).trim(); return }
      if (!name && !code) return
      if (!g.code && !name.includes('(')) { const m = name.match(/^(.*[\u4e00-\u9fa5])\s+([A-Z][\w#%+-]{0,9})$/); if (m) { name = m[1]; code = m[2] } }
      const same = name.replace(/\s/g, '').match(/^(.{2,})\1$/)
      if (same) name = same[1]
      name ||= code
      const arrow = (value + ' ' + v('flag')).match(/[↑↓⬆⬇]|(?:^|\s)([HL])(?:\s|$)/)?.[0].trim()
      value = value.replace(/\s*[↑↓⬆⬇]\s*/g, ' ').replace(/\s+[HL]$/, '').replace(/([阴阳陰陽]性)\s*[(（][-+±][)）]/, '$1').replace(/^([<>≤≥])\s+/, '$1').trim()
      let unit = v('unit').replace(/\s/g, '')
      const word = unit.match(/^([阴阳陰陽]性)(?:[(（][-+±][)）])?(.*)$/)   // printed between the two columns
      if (word) { value = value ? value + ' ' + word[1] : word[1]; unit = word[2] }
      // A long name can run straight into its number, before the result column begins.
      const glued = !/\d/.test(value) && name.match(/^(.*[\u4e00-\u9fa5)])\s*([<>≤≥]?\d+\.\d+)$/)
      if (glued) { name = glued[1]; value = (glued[2] + ' ' + value).trim() }
      value = value.replace(/陽性/g, '阳性').replace(/陰性/g, '阴性')
      // Trust each character's own score: one doubtful digit is enough to ask for a check.
      const weak = k => g[k]?.some(c => c.p < .8 && /[\d.<>+\-±/阴阳性A-Z]/.test(c.c))
      const why = !value ? '结果没有认清，请看原件填写' : weak('value') ? '结果中有字不太清楚' : weak('range') ? '参考区间中有字不太清楚' : ''
      const item = { name, code: code === name ? '' : code, value, unit, range: v('range').replace(/\s/g, ''), flag: /[↑⬆H]/.test(arrow || '') ? 'high' : /[↓⬇L]/.test(arrow || '') ? 'low' : '', why }
      groups.last[gi] = item
      out.push(item)
    })
  }
  return verify(out).map(({ why, ...it }) => ({ ...it, check: why || it.check, ...(why && { unsure: true }) }))
}

/** "检验项目: 病毒筛查8项 执行科室: …" names the whole report. */
export const titleOf = t => clean(t).match(/检[验查]项目[:：]\s*([^\n:：]{2,40}?)\s*(?=(?:执行|送检|申请|标本|临床|科别|床号|备注)[^\n]{0,6}[:：]|\n|$)/)?.[1] || ''

export function report(words) {
  const rows = layout(words)
  // Phone status bar and web address above a screenshot are not part of the report.
  const top = rows.findIndex(r => /^(病历详情|.*\.(com|cn)(\/\S*)?)$/.test(textOf(r).trim()))
  const site = rows.slice(0, 8).findLastIndex(r => /\b[\w-]+\.(com|cn|net)\b/.test(textOf(r)))
  const body = rows.slice(site >= 0 ? site + 1 : top >= 0 && top < 6 ? top + 1 : 0)
  const chars = body.flatMap(r => r.cells.flatMap(c => c.chars))
  return { text: clean(body.map(textOf).join('\n')), items: labRows(body), sure: chars.length ? chars.reduce((s, c) => s + c.p, 0) / chars.length : 0 }
}
