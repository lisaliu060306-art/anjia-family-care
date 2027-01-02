import test from 'node:test'
import assert from 'node:assert/strict'
import { general, needsAi, unpack, unmark, analyze, answer, audit, buildContext, classify, dateOf, judge, pairUp, parseItems, parseRange, redact, types, urgent, verify } from '../src/lib/logic.js'
import { normalize } from '../src/lib/ai.js'

const rec = (o = {}) => ({ id: 'a', owner: 'x', cat: 'blood', title: '血常规', date: '2026-05-01', hospital: '', text: '', note: '', files: [], warnings: [], ...o })
const lab = (name, value, unit, range, flag = '', code = '') => ({ name, code, value, unit, range, flag, check: '' })

test('lab rows in the layouts hospitals print', () => {
  const rows = parseItems(`1 白细胞计数 WBC 11.2 ↑ 3.5-9.5 10^9/L
血红蛋白(HGB) 98 g/L ↓ 130-175
*肌酐 88 μmol/L 57~111
癌胚抗原 CEA 3.1 ng/mL <5.0
检查日期 2026 3-5
葡萄糖 5.6 mmol/L 3.9-6.1`)
  assert.deepEqual(rows.map(r => [r.name, r.code, r.value, r.unit, r.range, r.flag]), [
    ['白细胞计数', 'WBC', '11.2', '10^9/L', '3.5-9.5', 'high'], ['血红蛋白', 'HGB', '98', 'g/L', '130-175', 'low'],
    ['肌酐', '', '88', 'μmol/L', '57~111', ''], ['癌胚抗原', 'CEA', '3.1', 'ng/mL', '<5.0', ''], ['葡萄糖', '', '5.6', 'mmol/L', '3.9-6.1', '']])
})
test('a misread arrow never becomes the result', () => {
  const [a, b] = parseItems('血红蛋白 HGB 112 1 130-175 g/L\n白细胞计数 WBC 11.2 t 3595 1079/L')
  assert.equal(a.value, '112'); assert.equal(a.range, '130-175'); assert.ok(a.check)
  assert.equal(judge(a), '')
  assert.deepEqual([b.value, b.range, b.check], ['11.2', '', '参考区间没有认清'])
})
test('reports whose results are words, not numbers', () => {
  const t = `序号 检验项目 结果 单位 参考区间
1 抗A ABO血型正定型(A抗原) 阴性
2 抗B ABO血型正定型(B抗原) 4+
6 自身对照(血型) 自身对照(血型) 阴性
9 血型 血型 B型
10 Rh(D) Rh(D)血型结果 陽性
12 II细胞 抗体筛查(II细胞) 阴性
14 结果判读 结果判读 阴性
15 直接抗人球蛋白试验 +/-
注1:本报告仅对送检标本负责`
  assert.deepEqual(parseItems(t).map(i => [i.name, i.code, i.value]), [['ABO血型正定型(A抗原)', '抗A', '阴性'], ['ABO血型正定型(B抗原)', '抗B', '4+'], ['自身对照(血型)', '', '阴性'], ['血型', '', 'B型'], ['Rh(D)血型结果', 'Rh(D)', '阳性'], ['抗体筛查(II细胞)', 'II细胞', '阴性'], ['结果判读', '', '阴性'], ['直接抗人球蛋白试验', '', '+/-']])
  assert.equal(analyze(rec({ text: t })).flags.length, 0)   // Rh positive is not an abnormal mark
  const o = parseItems(t.replace('+/-', '').replace('B型', 'BA!'), true)
  assert.deepEqual(o.filter(i => !i.value).map(i => i.name.slice(0, 2)), ['血型', '直接']); assert.ok(o.every(i => i.value || i.check)); assert.ok(o[1].check)
  assert.deepEqual(parseItems('未见异常\nHER2 阳性\n建议复查'), [])
  assert.match(analyze(rec({ items: [lab('乙肝表面抗原', '阳性', '', '')] })).flags[0], /阳性结果/)
})
test('ranges and judging', () => {
  assert.deepEqual(parseRange('3.5--9.5'), { lo: 3.5, hi: 9.5 })
  assert.equal(judge({ value: '5.0', range: '<5.0' }), 'high'); assert.equal(judge({ value: '5.0', range: '≤5.0' }), '')
  assert.equal(judge({ value: '阴性', range: '阴性' }), ''); assert.equal(judge({ value: '2', range: '' }), '')
})
test('verify catches likely misreads', () => {
  const [a, b, c, d] = verify([lab('钾', '42', 'mmol/L', '3.5-5.3', 'low'), lab('钠', '1□0', '', '137-147'), lab('白细胞', '620', '', '3.5-9.5', 'high'), lab('钙', '2.3', '', '2.1-2.6')])
  assert.match(a.check, /箭头/); assert.match(b.check, /看不清/); assert.match(c.check, /小数点/); assert.equal(d.check, '')
  assert.match(verify([lab('钙', '2.8', '', '')], '钙 2.3 mmol/L')[0].check, /PDF/)
})
test('dates never come from the birth date', () => {
  assert.equal(dateOf('出生日期 1945-03-02 报告日期：2026年4月9日'), '2026-04-09'); assert.equal(dateOf('2026-13-40'), undefined)
})
test('classify', () => { assert.equal(classify('胸部 CT 增强'), 'contrast'); assert.equal(classify('颅脑磁共振平扫'), 'mri'); assert.equal(classify('糖化报告', { z: '糖化' }), 'z') })
test('negatives are not reported as positive', () => assert.equal(analyze(rec({ cat: 'path', text: 'HER2 非阳性' })).flags.length, 0))

const older = rec({ id: 'o', date: '2026-01-01', items: [lab('血红蛋白', '110', 'g/L', '130-175', 'low', 'HGB'), lab('血糖', '100', 'mg/dL', '70-110')] })
const newer = rec({ id: 'n', items: [lab('血红蛋白测定', '121', 'g/L', '130-175', 'low', 'HGB'), lab('血糖', '5.6', 'mmol/L', '3.9-6.1')] })
test('comparison pairs rows and refuses mixed units', () => {
  const p = pairUp(older, newer)
  assert.equal(p[0].dir, '升高'); assert.equal(p[1].comparable, false)
  const a = answer('对比最近两次血常规', [newer, older])
  assert.match(a.text, /110 → 121/); assert.match(a.text, /单位不同/); assert.deepEqual(a.refs, ['n', 'o'])
})
test('offline helper finds a value', () => { const a = answer('上次血红蛋白是多少？', [newer, older]); assert.match(a.text, /121/); assert.doesNotMatch(a.text, /110/) })
test('emergencies are caught; past events are not', () => { assert.ok(urgent('爷爷现在胸痛 喘不上气')); assert.ok(!urgent('上次胸痛医生说了什么')) })
test('context hides identifiers and keeps stable numbering', () => {
  const c = buildContext([newer, rec({ id: 'v', cat: 'visit', title: '复诊', text: '姓名：王某某 身份证 110101194501011234 电话 13800138000', note: '三个月后复查' })], '医生说了什么', { ...types, visit: '就诊笔记' })
  assert.doesNotMatch(c.text, /110101194501011234|13800138000|王某某/); assert.match(c.text, /\[R2\].*复诊/); assert.match(c.text, /三个月后复查/)
  assert.equal(redact('血红蛋白 121'), '血红蛋白 121')
})
test('audit flags numbers that are not in the records', () => {
  const ctx = '[R1] 2026-05-01 血红蛋白 | 121 | g/L | 130-175'
  assert.deepEqual(audit('血红蛋白 121 g/L，低于 130-175 [R1]', ctx, '', 1), { refs: [0], odd: [], uncited: false })
  assert.deepEqual(audit('血红蛋白 112 g/L [R1][R9]', ctx, '', 1), { refs: [0], odd: ['112'], uncited: false })
  assert.equal(audit('血红蛋白 121', ctx, '', 1).uncited, true)
  assert.deepEqual(audit('正常 [R1]\n一般来说：成人约 150', ctx, '', 1).odd, [])
})
test('tells health questions from record look-ups', () => {
  for (const q of ['最近总是头晕，可能是什么原因？', '贫血平时吃什么好？', '感冒药和降压药能一起吃吗？', '膝盖疼挂什么科', '白细胞偏高是什么意思', '老人便秘', '爷爷最近老说没力气，要去看医生吗？', '最近膝盖疼', '有，三天了']) assert.ok(general(q), q)
  for (const q of ['上次血红蛋白是多少？', '最近做了哪些检查？', '上次医生说了什么？', '哪些项目有异常标记？', '对比最近两次血常规', '医生有什么建议']) assert.ok(!general(q), q)
})
test('a health question without AI says so, instead of asking for an upload', () => {
  for (const q of ['咳嗽有血怎么办', '咳血了', '痰里有血，一直咳', 'i have blood while i was coughing']) { assert.ok(urgent(q), q); assert.ok(needsAi(q), q) }
  assert.ok(needsAi('膝盖疼')); assert.ok(!needsAi('怎么上传报告')); assert.ok(!needsAi('上次血红蛋白是多少'))
  for (const q of ['血糖高能吃水果吗', '最近血常规', '贫血吃什么']) assert.ok(!urgent(q), q)
})
test('web sources: only real, cited ones survive', () => {
  const s = [{ n: 1, title: 'A', site: '默沙东', url: 'https://www.msdmanuals.cn/a' }, { n: 2, title: 'B', url: 'javascript:alert(1)' }, { n: 3, title: 'C', url: 'https://who.int/c' }]
  const r = unpack('多喝水[ref_1]。**休息**[ref_2][ref_9]\u001e' + JSON.stringify(s))
  assert.equal(r.text, '多喝水[ref_1]。休息'); assert.deepEqual(r.sources.map(x => x.n), [1])
  assert.deepEqual(unpack('好[ref_1]\u001e[]'), { text: '好', sources: [] }); assert.equal(unmark('a[ref_12]b'), 'ab')
})
test('general answers: only record lines are checked against the records', () => {
  const ctx = '[R1] 血红蛋白 | 121'
  assert.deepEqual(audit('每天盐少于 5 克，血压 140/90 以上要就医[ref_1]', ctx, '', 1, true), { refs: [], odd: [], uncited: false })
  assert.deepEqual(audit('血红蛋白 112 [R1]\n一天 1500 毫升水', ctx, '', 1, true).odd, ['112'])
  assert.match(buildContext([], '头晕', types).text, /没有任何记录/)
})
test('model output is coerced, never trusted', () => {
  const n = normalize({ category: 'evil', examDate: '2026-02-31', items: [{ name: '钾', value: 4.2, flag: 'H' }, null, { value: 1 }], unclear: 'x' })
  assert.equal(n.category, 'other'); assert.equal(n.date, ''); assert.equal(n.items.length, 1); assert.equal(n.items[0].value, '4.2'); assert.equal(n.items[0].flag, 'high')
})
test('summary leaves out form fields and signatures', () => {
  const t = '临床诊断:\n检测仪器:Infinity_3\n采样地点:7A病区\n检验者:某某\n报告时间:2026-12-21 08:59'
  assert.equal(analyze(rec({ text: t, items: [lab('钾', '4.2', 'mmol/L', '3.5-5.3')] })).summary, '')
  assert.match(analyze(rec({ cat: 'ct', text: '影像诊断:\n右肺小结节\n报告时间:2026-01-01' })).summary, /右肺小结节/)
  assert.doesNotMatch(analyze(rec({ cat: 'ct', text: '影像诊断:\n右肺小结节\n报告时间:2026-01-01' })).summary, /报告时间/)
})
