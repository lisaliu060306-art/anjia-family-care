import test from 'node:test'
import assert from 'node:assert/strict'
import { report, titleOf } from '../src/lib/table.js'

// Builds words at given x positions, 20 px tall, with an optional tilt.
const W = 10
const page = (rows, tilt = 0) => rows.flatMap((r, i) => Object.entries(r).map(([x, t]) => {
  const o = typeof t === 'string' ? { t } : t, w = [...o.t].reduce((s, c) => s + (/[\u3400-\u9fff]/.test(c) ? 2 * W : W), 0)
  let u = -w / 2
  const chars = [...o.t].map(c => { const k = /[\u3400-\u9fff]/.test(c) ? 2 * W : W; u += k; return { c, p: o.p ?? .99, u: u - k / 2 } })
  const cx = +x + w / 2, cy = 40 + i * 30, c = Math.cos(tilt), s = Math.sin(tilt)
  return { cx: cx * c - cy * s, cy: cx * s + cy * c, w, h: 22, angle: tilt, chars, ink: o.pale ? 215 : 40, paper: 250 }
}))
const head = { 20: '序号', 180: '检验项目', 520: '结果', 760: '单位', 880: '参考区间', 1040: '检验方法' }
const rows = [
  { 20: '检验项目:病毒筛查2项', 400: '执行科室:检验科' }, head,
  { 20: '1', 80: 'HBsAg', 180: '★乙肝表面抗原', 520: '<0.05', 760: 'IU/ml', 880: '<0.05', 1040: '电化学发光' },
  { 20: '2', 80: 'HBeAb', 180: '*乙肝e抗体', 520: '1.64', 660: '阴性(-) COI', 880: '>1.00', 1040: '电化学发光' },
  { 20: '3', 80: 'HIV', 180: '*人免疫缺陷病毒抗体联合检测检测0.23', 560: { t: 'UNIVE', pale: true }, 690: '阴性(-)COI', 880: '<1.00' },
  { 80: 'Ag/Ab' },
  { 20: '4', 80: 'K', 180: '钾', 520: '5.9', 600: '↑', 760: 'mmol/L', 880: '3.5-5.3' },
  { 20: '5', 180: '血型', 520: { t: 'B型', p: .6 } },
  { 20: '检测仪器:X', 520: '采样时间' },
]
const want = [['乙肝表面抗原', 'HBsAg', '<0.05', 'IU/ml', '<0.05', ''], ['乙肝e抗体', 'HBeAb', '1.64 阴性', 'COI', '>1.00', ''], ['人免疫缺陷病毒抗体联合检测检测', 'HIV Ag/Ab', '0.23 阴性', 'COI', '<1.00', ''], ['钾', 'K', '5.9', 'mmol/L', '3.5-5.3', 'high'], ['血型', '', 'B型', '', '', '']]
const pick = r => r.items.map(i => [i.name, i.code, i.value, i.unit, i.range, i.flag])

test('columns are read by position, straight or tilted, ignoring the watermark', () => {
  assert.deepEqual(pick(report(page(rows))), want)
  assert.deepEqual(pick(report(page(rows, .02))), want)
})
test('a doubtful character asks for a check', () => { const i = report(page(rows)).items; assert.ok(i[4].check); assert.equal(i[0].check, '') })
test('sheets printed in two halves', () => {
  const h = { 20: '项目', 200: '结果', 300: '参考值', 500: '项目', 700: '结果', 800: '参考值' }
  assert.deepEqual(report(page([h, { 20: '钠', 200: '140', 300: '137-147', 500: '氯', 700: '101', 800: '99-110' }])).items.map(i => [i.name, i.value, i.range]), [['钠', '140', '137-147'], ['氯', '101', '99-110']])
})
test('title', () => assert.equal(titleOf('检验项目:病毒筛查8项执行科室:检验科'), '病毒筛查8项'))
