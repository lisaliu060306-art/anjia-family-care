// 自动生成，请勿直接修改。源文件在仓库的 src/ 和 wechat/src/，运行 npm run wechat 重新生成。
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// <stdin>
var stdin_exports = {};
__export(stdin_exports, {
  NEEDS_AI: () => NEEDS_AI,
  URGENT: () => URGENT,
  analyze: () => analyze,
  answer: () => answer,
  audit: () => audit,
  buildContext: () => buildContext,
  classify: () => classify,
  clean: () => clean,
  content: () => content,
  dateOf: () => dateOf,
  general: () => general,
  hospital: () => hospital,
  itemsOf: () => itemsOf,
  judge: () => judge,
  line: () => line,
  needsAi: () => needsAi,
  normalize: () => normalize,
  pairUp: () => pairUp,
  parseItems: () => parseItems,
  parseRange: () => parseRange,
  positive: () => positive,
  redact: () => redact,
  state: () => state,
  types: () => types,
  unmark: () => unmark,
  unpack: () => unpack,
  urgent: () => urgent,
  validDate: () => validDate,
  verify: () => verify,
  words: () => words
});
module.exports = __toCommonJS(stdin_exports);

// src/lib/logic.js
var types = { ct: "CT 平扫", contrast: "增强 CT", mri: "磁共振 MRI", blood: "血液检查", xray: "X 光检查", pet: "PET-CT", ultra: "超声检查", path: "病理检查", photo: "症状照片", other: "其他检查" };
var tests = {
  pet: /PET[-\/]?CT|PET检查|正电子|^PET\b/i,
  mri: /磁共振|MRI|MR平扫|MR检查|核磁/i,
  contrast: /增强CT|CT.{0,6}增强|加强CT|CTA\b|contrastCT|enhancedCT/i,
  xray: /胸片|胸透|X[光线]|X-?RAY|DR检查|放射摄影/i,
  ultra: /超声|B超|彩超|多普勒|ultrasound/i,
  path: /病理|活检|免疫组化|组织学|切片|biopsy|pathology/i,
  ct: /(^|[^a-z])CT([^a-z]|$)|computedtomography/i,
  blood: /标本[种类型]{2}:?(?:全血|血清|血浆|静脉血|血)|肝炎病毒|病毒筛查|梅毒|肿瘤标志|血液|血常规|血型|用血|备血|配血|抗体筛查|凝血|血生化|血清|血浆|白细胞|红细胞|血小板|血糖|血红蛋白|肝功能|肾功能|血脂|生化检验|CBC\b|blood|WBC|platelet/i,
  photo: /症状|皮疹|伤口|皮损|症候|symptom|rash/i
};
var radicals = { "⺠": "民", "⻓": "长", "⻅": "见", "⻛": "风", "⻢": "马", "⻩": "黄", "⻣": "骨", "⻋": "车", "⻔": "门", "⻚": "页", "⻝": "食", "⻥": "鱼", "⻦": "鸟", "⻬": "齐" };
var clean = (t) => t.normalize("NFKC").replace(/[⺠⻓⻅⻛⻢⻩⻣⻋⻔⻚⻝⻥⻦⻬]/g, (c) => radicals[c]).replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, "$1").replace(/[ \t]+/g, " ").replace(/\r/g, "").trim();
function classify(t, custom = {}) {
  const s2 = clean(t).replace(/[\s_]/g, "");
  for (const [id, n] of Object.entries(custom)) if (s2.includes(n)) return id;
  return Object.keys(tests).find((k) => tests[k].test(s2)) || "other";
}
var validDate = (v) => /^(19|20)\d\d-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
function dateOf(t) {
  let first;
  for (const m of t.matchAll(/(19\d\d|20\d\d)\s*[-年.\/]\s*(\d\d?)\s*[-月.\/]\s*(\d\d?)日?/g)) {
    const pre = t.slice(Math.max(0, m.index - 12), m.index).replace(/\s/g, "");
    if (/出生|生日|DOB|birth/i.test(pre)) continue;
    const val = [m[1], m[2].padStart(2, "0"), m[3].padStart(2, "0")].join("-");
    if (!validDate(val)) continue;
    if (/检查|报告|采样|检验|取材|就诊/.test(pre)) return val;
    first || (first = val);
  }
  return first;
}
var hospital = (t) => {
  var _a;
  return ((_a = clean(t).match(/[\u4e00-\u9fa5]{2,20}(?:医院|卫生院|体检中心|医疗中心)/)) == null ? void 0 : _a[0]) || "";
};
function parseRange(s2) {
  s2 = clean(String(s2 || "")).replace(/[\[\]()\s]/g, "");
  let m = s2.match(/^(-?\d+(?:\.\d+)?)(?:--?|~|至|—|–|～)(-?\d+(?:\.\d+)?)/);
  if (m && +m[1] < +m[2]) return { lo: +m[1], hi: +m[2] };
  if (m = s2.match(/^(?:<=?|≤|小于)(\d+(?:\.\d+)?)/)) return { hi: +m[1], open: !/^(<=|≤)/.test(s2) };
  if (m = s2.match(/^(?:>=?|≥|大于)(\d+(?:\.\d+)?)/)) return { lo: +m[1], open: !/^(>=|≥)/.test(s2) };
  return null;
}
var number = (v) => /^[+-]?\d+(\.\d+)?$/.test(v = clean(String(v != null ? v : "")).replace(/\s*[(（]?弱?[阴阳]性.*$/, "").replace(/\s*[↑↓HL]$/, "")) ? +v : NaN;
function judge({ value, range, unsure }) {
  if (unsure) return "";
  const v = number(value), r = parseRange(range);
  if (isNaN(v) || !r) return "";
  if (r.hi != null && (v > r.hi || r.open && v === r.hi)) return "high";
  if (r.lo != null && (v < r.lo || r.open && v === r.lo)) return "low";
  return "";
}
function verify(items, source = "") {
  const flat = clean(source).replace(/\s/g, "");
  return items.map((it) => {
    const why = [], calc = judge(it), v = number(it.value), r = parseRange(it.range);
    if (/□/.test(it.name + it.value + it.unit + it.range)) why.push("有看不清的字");
    if (!it.value) why.push("缺少结果");
    if (r && !isNaN(v)) {
      if (["high", "low"].includes(it.flag) && it.flag !== calc) why.push("箭头与参考区间不符");
      if (!it.flag && calc) why.push("超出区间但原文没有标记");
      if (r.hi > 0 && v > r.hi * 30 || r.lo > 0 && v > 0 && v < r.lo / 30) why.push("数值相差过大，小数点可能有误");
    }
    if (flat && it.value && !flat.includes(clean(it.value).replace(/\s/g, ""))) why.push("与 PDF 原文不一致");
    return { ...it, check: why.join("；") };
  });
}
var UNIT = String.raw`(?:(?:[x×*]?\s?10\^?\d{1,2}\/[a-zA-Zμµ]+)|[a-zA-Zμµ%‰][a-zA-Zμµ%\/·^*×0-9.]*)`;
var NUM = String.raw`[<>≤≥]?\d+(?:\.\d+)?`;
var RANGE = String.raw`\d+(?:\.\d+)?\s?(?:--?|~|至|—|–)\s?\d+(?:\.\d+)?|[<>≤≥]\s?\d+(?:\.\d+)?`;
var named = (names, m) => m && Object.fromEntries(names.map((n, i) => [n, m[i + 1]]));
var ROW = new RegExp(String.raw`^(?:\d{1,2}[.、 ]\s?)?\*?([^\d<>≤≥:]*[\u4e00-\u9fa5a-zA-Z][^<>≤≥:]*?)[ :]+(${NUM})\s?([↑↓]|[HL](?= ))?\s?(${UNIT})?\s?([↑↓]|[HL](?= ))?\s+[\[(]?(${RANGE})[\])]?\s?(${UNIT})?\s?([↑↓HL])?$`);
var LOOSE = new RegExp(String.raw`^\*?([\u4e00-\u9fa5a-zA-Z][^<>≤≥:]*?) \(?([A-Z][A-Za-z0-9#%+\-]{1,9})\)?[ :]+(${NUM})(?= |$)(.*)$`);
var QUAL = /^(.*?[\u4e00-\u9fa5a-zA-Z)])(?:\s*(弱?[阴阳陰陽]性|未检出|未见|[ABO]{1,2}型)|\s+([1-4]\+|\+\/-|±|\+{1,4}|-))$/;
function wordRows(text, ocr) {
  var _a;
  const out = [];
  let last = 0;
  for (const raw of clean(text || "").split(/\n+/)) {
    const l = raw.trim(), seq = +(((_a = l.match(/^(\d{1,2})[.、 ]\s*(?=\D)/)) == null ? void 0 : _a[1]) || 0), body = seq ? l.replace(/^\d{1,2}[.、 ]\s*/, "") : l;
    const m = body.match(QUAL), g = m && { name: m[1], value: m[2] || m[3] };
    const next = seq && last && seq > last && seq - last <= 5 && !/[:：]/.test(body);
    if (g ? /[:：，。,]|[非不未无呈为示]$/.test(g.name) || g.name.length > 50 : !next) continue;
    if (seq) last = seq;
    let [code, ...rest] = (g ? g.name : body).trim().split(" "), name = rest.join("");
    if (name.startsWith("(") || (name.match(/[\u4e00-\u9fa5]/g) || []).length < 2) {
      name = code + name;
      code = "";
    }
    const twin = name.match(/^(.{2,8}?)(.{2,}\(\1\))$/);
    if (twin) {
      code = twin[1];
      name = twin[2];
    }
    if (ocr) name = name.replace(/AB[0O]O?血型/g, "ABO血型").replace(/抗体[得箭利科第]查/g, "抗体筛查").replace(/([AB])?抗诛/g, "$1抗原");
    name = name.replace(/^(.{2,})\1$/, "$1");
    const value = g ? g.value.replace("陰", "阴").replace("陽", "阳") : "";
    const why = !g ? "结果没有认清，请看原件填写" : !ocr || /性|未/.test(value) ? "" : value === "+" ? "请看原件：也可能是 +/-" : "请对照原件核对结果";
    out.push({ name, code: ocr || code === name ? "" : code, value, unit: "", range: "", flag: "", check: why, ...why && { unsure: true } });
  }
  return out.filter((i) => i.value).length >= 3 ? out : [];
}
var positive = (it) => /阳性/.test(it.value) && !/非阳性/.test(it.value) && !/血型|Rh|抗[ABD]\b/i.test(it.name + it.code);
function parseItems(text, ocr = false) {
  const rows = numberRows(text);
  return rows.length ? [...rows, ...wordRows(text, ocr).filter((w) => w.value && !rows.some((r) => r.name === w.name))] : wordRows(text, ocr);
}
function numberRows(text) {
  var _a;
  const out = [];
  for (const raw of clean(text || "").split(/\n+/)) {
    const row = raw.trim().replace(/( \d+(?:\.\d+)?) [tTlIJ1!|] (?=[\[(]?\d+(?:\.\d+)?(?:-|~| |$))/, "$1 ? "), arrow = / \? /.test(row);
    const g = named(["name", "value", "f1", "u1", "f2", "range", "u2", "f3"], row.replace(" ? ", " ").match(ROW));
    if (!g || / \d+(\.\d+)?$/.test(g.name)) {
      const l = named(["name", "code", "value", "rest"], row.match(LOOSE));
      if (l && /\d/.test(l.rest) && !/日期|时间|电话|编号/.test(l.name)) out.push({ name: l.name.trim(), code: l.code, value: l.value, unit: "", range: "", flag: "", ocr: "参考区间没有认清" });
      continue;
    }
    if (g.name.length > 40 || /日期|时间|年龄|电话|页|床号|编号/.test(g.name) || g.u1 && g.u2 && g.u1 !== g.u2) continue;
    const code = ((_a = g.name.match(/(?:^|[\s(])([A-Z][A-Za-z0-9#%+\-]{0,9})\)?$/)) == null ? void 0 : _a[1]) || "";
    const name = (code ? g.name.replace(/[\s(]*[A-Za-z0-9#%+\-]+\)?$/, "") : g.name).trim() || code;
    const f = g.f1 || g.f2 || g.f3 || "";
    out.push({ name, code: code === name ? "" : code, value: g.value, unit: g.u1 || g.u2 || "", range: g.range.replace(/\s/g, ""), flag: /[↑H]/.test(f) ? "high" : /[↓L]/.test(f) ? "low" : "", ocr: arrow ? "结果后面可能有箭头没认出" : "" });
  }
  return verify(out).map(({ ocr, ...it }) => ({ ...it, check: ocr || it.check, ...ocr && { unsure: true } }));
}
var itemsOf = (r) => r.items || parseItems(r.text);
var state = (it) => it.flag || judge(it);
var words = { high: "偏高", low: "偏低", abnormal: "有异常标记" };
var line = (it) => [it.name + (it.code ? ` (${it.code})` : ""), it.value, it.unit, it.range && `参考 ${it.range}`].filter(Boolean).join(" ");
function analyze(r) {
  const rows = clean(r.text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean), key = [], flags = [];
  const items = itemsOf(r);
  for (const it of items) {
    const calc = judge(it);
    if (positive(it)) flags.push("阳性结果 · " + line(it));
    else if (it.flag) flags.push(`原文标记${words[it.flag] || ""} · ${line(it)}`);
    else if (calc) flags.push(`${calc === "high" ? "高于" : "低于"}所列区间 · ${line(it)}`);
  }
  let focus = false;
  for (const l of rows) {
    if (/^(临床诊断[:：]?\s*$|检[测验]仪器|采样地点|检[验查]者|审核者|报告者|(申请|采样|接收|报告|检[验查]|打印)时间|注\d?[:：]|地址|电话)/.test(l)) {
      focus = false;
      continue;
    }
    if (/报告医[生师]|审核医[生师]|签名|影像所见|^备注|^报告日期/.test(l)) focus = false;
    if (/影像诊断|检查结论|印象|提示:|诊断:|结论:|小结|病理诊断|诊断意见|impression|conclusion|findings/i.test(l)) focus = true;
    if (focus || /建议|复查|随访|复诊/.test(l)) key.push(l);
    if (!items.length && /[↑↓⇧⇩]|(?:^|\s)[HL](?:\s|$)|偏高|偏低|(?:^|[^非])阳性|危急值/.test(l)) flags.push("原文标记 · " + l);
  }
  const own = [r.conclusion, r.advice].filter(Boolean).join("\n");
  const picked = key.length ? key : rows.filter((x) => !/(住院号|身份证|姓名|出生日期|性别|条码|年龄|医院$|报告时间|联系电话|科室)/.test(x));
  const summary = own || (items.length && !key.length ? "" : picked.join("\n"));
  return { summary: summary.slice(0, 600) + (summary.length > 600 ? "…" : ""), flags, focus: !!(own || key.length) };
}
var content = (r) => [r.title, r.hospital, r.text, r.conclusion, r.advice, r.note, r.date, ...(r.items || []).map(line), ...r.files.map((f) => f.name)].filter(Boolean).join("\n");
var synonyms = [["白细胞", "WBC"], ["血红蛋白", "HGB", "HB"], ["血小板", "PLT"], ["红细胞", "RBC"], ["葡萄糖", "血糖", "GLU"], ["血压", "收缩压", "舒张压"], ["肌酐", "CREA", "CR"], ["甘油三酯", "TG"], ["胆固醇", "TC", "CHOL"], ["尿酸", "UA"], ["糖化血红蛋白", "HBA1C"], ["谷丙转氨酶", "丙氨酸氨基转移酶", "ALT"], ["谷草转氨酶", "天门冬氨酸氨基转移酶", "AST"], ["癌胚抗原", "CEA"]];
var same = (a, b) => {
  const n = (x) => clean(x).replace(/[\s()]|计数|测定/g, "").toUpperCase();
  if (a.code && b.code && n(a.code) === n(b.code)) return true;
  return n(a.name) === n(b.name);
};
function pairUp(older, newer) {
  return itemsOf(newer).flatMap((b) => {
    const a = itemsOf(older).find((x2) => same(x2, b));
    if (!a) return [];
    const comparable = a.unit === b.unit, x = number(a.value), y = number(b.value);
    return [{ a, b, comparable, dir: !comparable || isNaN(x) || isNaN(y) ? "" : y > x ? "升高" : y < x ? "降低" : "不变" }];
  });
}
var urgent = (q) => /胸痛|昏迷|大出血|呼吸困难|喘不上气|急救|意识不清|突然偏瘫|说不清话|[咳咯吐呕].{0,4}血|血.{0,8}咳|便血|黑便|chestpain|unconscious|cough.{0,12}blood|blood.{0,20}cough|vomit.{0,10}blood|can'?tbreathe/.test(q = q.replace(/\s/g, "").toLowerCase()) && !/上次|之前|以前|去年|曾经|记录|报告|病历|医生说|说过|档案/.test(q);
var general = (q) => /为什么|为啥|怎么办|怎么回事|怎么[治缓调降补预护照吃]|如何|原因|什么意思|什么病|能不能|可不可以|[可能](?:以)?[吃喝用做]|不能|注意|饮食|吃什么|严重|要不要|需不需要|需要|挂什么|什么科|哪个科|副作用|正常吗|危险|预防|会不会|是不是|建议|看医生|没力气|不舒服|难受|发烧|发热|咳嗽|失眠|睡不着|恶心|头晕|便秘|拉肚子|[头胃牙腿腰背嗓膝胸肚].{0,2}[疼痛酸麻胀]/.test(q) && !/医生.{0,4}建议/.test(q) || !/上次|最近|这次|哪次|几次|哪天|多少|哪些(?:项目|检查|结果)|做了|记录|档案|报告|病历|对比|比较|变化|趋势|笔记|医嘱|医生[说讲]|医生.{0,4}建议|嘱咐|复诊时/.test(q);
var needsAi = (q) => general(q) && !/上传|怎么用|添加|保存|备份/.test(q);
var NEEDS_AI = "这是健康问题，需要开启 AI 才能回答，不用先上传报告。点下面的「开启 AI」，开启后再问一次。";
var URGENT = "如果现在正在出现紧急症状，请立即拨打 120 或联系当地急救服务，不要等待应用回复。";
var termOf = (q) => {
  const s2 = q.toUpperCase(), hit = synonyms.filter((a) => a.some((w) => /^[A-Z]/.test(w) ? new RegExp(`(^|[^A-Z])${w}($|[^A-Z])`).test(s2) : s2.includes(w)));
  return hit.sort((a, b) => Math.max(...b.map((w) => s2.includes(w) ? w.length : 0)) - Math.max(...a.map((w) => s2.includes(w) ? w.length : 0)))[0];
};
var tokensOf = (q) => (q.replace(/请|帮我|查一下|帮忙|找一下|最近|上次|这次|最新|以前|记录|有没有|哪天|关于|说了什么|看看|分析|报告|检查|结果|是什么|如何|怎么样|多少|什么|显示|的|吗|了|[，。？?！!,]/g, "").match(/[a-z]{2,}|[\u4e00-\u9fff]{2,}/g) || []).flatMap((w) => /[a-z]/.test(w) ? [w] : Array.from(w.slice(1), (_, i) => w.slice(i, i + 2)));
function answer(input, records, custom = {}) {
  var _a, _b;
  const q = clean(input).replace(/\s/g, "").toLowerCase(), reply = (text, refs2 = []) => ({ text, refs: refs2 });
  if (urgent(q)) return reply(URGENT);
  if (/吃什么药|加药|减药|药量|剂量|停药|换药|开药|怎么治|用药方案|确诊|严重吗|是不是癌|会死|diagnos|dosage/.test(q) && !/医生|医嘱|嘱咐|笔记/.test(q))
    return reply("我可以查找原文和医生嘱咐，不能判断病情、确诊或调整用药。请向接诊医生确认。");
  if (/怎么上传|怎么用|如何添加|怎么保存/.test(q)) return reply("在首页选择家人，点「上传报告」，选择照片或 PDF。核对日期、分类和文字后保存。医生的口头建议可写进「就诊笔记」。");
  if (!records.length) return reply("这位家人还没有记录。请先上传报告或写下医生的话。");
  const term = termOf(q), flags = /异常|偏高|偏低|标记|超标|升高|不正常|超出|abnormal/.test(q), compare = /两次|对比|比较|变化|趋势|前后|compare/.test(q);
  const notes = /医嘱|医生|嘱咐|大夫|就诊|建议|复诊|复查|随访|笔记|doctor|note/.test(q), prepare = /问医生|问大夫|提问|复诊准备|就诊准备|该问/.test(q);
  let pool = records, cat = classify(q, custom);
  if (/就诊笔记|就诊记录/.test(q)) cat = "visit";
  if (cat !== "other" && !(cat === "blood" && term)) pool = pool.filter((r) => r.cat === cat || cat === "ct" && r.cat === "contrast");
  if (/最近.*检查|检查过什么/.test(q)) pool = pool.filter((r) => r.cat !== "visit");
  const year = (_a = q.match(/20\d\d/)) == null ? void 0 : _a[0];
  if (year) pool = pool.filter((r) => r.date.startsWith(year));
  if (compare && !term) {
    const labs = pool.filter((r) => itemsOf(r).length).slice(0, 2);
    const rows = labs.length === 2 ? pairUp(labs[1], labs[0]) : [];
    if (rows.length) return reply(`${labs[1].date} → ${labs[0].date}，共 ${rows.length} 项可以对照：

` + rows.map(({ a, b, comparable, dir }) => `• ${b.name}：${a.value} → ${b.value} ${b.unit}${comparable ? dir && `，${dir}` : `（单位不同：${a.unit || "未写"}，不能直接比较）`}${state(b) ? `，本次${words[state(b)]}` : ""}`).join("\n") + "\n\n升高或降低只是数字变化，是否有意义请问医生。", labs.map((r) => r.id));
  }
  const tokens = tokensOf(q);
  let hits = [];
  for (const r of pool) {
    const lines = clean([r.title, r.hospital, r.note, r.conclusion, r.advice, r.text].filter(Boolean).join("\n")).split(/\n+/).filter(Boolean);
    let text = "", score = 0;
    if (term) {
      const has = (s2) => term.some((w) => /^[A-Z]/.test(w) ? s2.toUpperCase().split(/[^A-Z0-9]+/).includes(w) : s2.includes(w));
      const its = itemsOf(r).filter((it) => has(it.name) || has(it.code || ""));
      text = its.length ? its.map((it) => line(it) + (state(it) ? ` · ${words[state(it)]}` : "") + (it.check ? " · 待核对" : "")).join("\n") : lines.filter(has).slice(0, 4).join("\n");
    } else if (flags) text = analyze(r).flags.slice(0, 12).join("\n");
    else if (notes && !prepare) text = r.note || r.advice || lines.filter((l) => /医嘱|建议|复查|复诊|随访/.test(l)).slice(0, 3).join("\n");
    else {
      const ranked = lines.map((s2) => [s2, tokens.filter((w) => s2.toLowerCase().includes(w)).length]).sort((a, b) => b[1] - a[1]);
      score = ((_b = ranked[0]) == null ? void 0 : _b[1]) || 0;
      text = score && !compare ? ranked.filter((p) => p[1]).slice(0, 3).map((p) => p[0]).join("\n") : analyze(r).summary || r.note || itemsOf(r).slice(0, 6).map(line).join("\n") || "仅有附件，请查看原件。";
    }
    if (text) hits.push({ r, text, score });
  }
  if (!hits.length) return reply(flags ? "未找到匹配的标记。文字识别可能遗漏内容，不能据此认定结果正常。" : "此家人的档案中没有找到相关内容。请更换关键词或补充原文。");
  if (hits.some((h) => h.score) && !compare && cat === "other") hits = hits.filter((h) => h.score).sort((a, b) => b.score - a.score);
  if (/几次|几份|有多少|总共/.test(q) && !term) return reply(`共找到 ${hits.length} 条相关记录。以下是部分来源。`, hits.slice(0, 5).map((h) => h.r.id));
  const chosen = hits.slice(0, compare ? 6 : /最近一次|最新|上次|最后一次|最近的/.test(q) ? 1 : 3), refs = chosen.map((h) => h.r.id);
  if (prepare) return reply(`可以带上以下原件，和医生确认这几件事。
• ${chosen[0].r.title} 中有哪些结果需要关注？
• 与以往相比有什么变化？
• 下次什么时候复查，需要带哪些资料？
• 什么情况需要提前就诊？`, refs);
  const intro = compare ? refs.length > 1 ? "相关记录如下。请核对单位和各自的参考区间。" : "只找到一次相关记录，暂时无法对照。" : flags ? "以下标记请对照原件核实。" : notes ? "以下是笔记或报告中的原话。" : term || chosen.some((h) => h.score) || cat !== "other" || /记录|最近|报告|概览/.test(q) ? "以下是相关记录摘录。" : "没有明确匹配，以下是近期记录供参考。";
  return reply(intro + "\n\n" + chosen.map(({ r, text }) => `${r.date} · ${r.title}
${text.slice(0, 500)}${text.length > 500 ? "…" : ""}`).join("\n\n"), refs);
}
var redact = (s2) => String(s2 || "").replace(/(^|\D)\d{17}[\dXx](?!\d)/g, "$1[身份证号]").replace(/(^|\D)1[3-9]\d{9}(?!\d)/g, "$1[手机号]").replace(/((?:姓\s*名|患者|住址|地址|住院号|门诊号|病历号|条码号?|登记号|医保号|联系电话)\s*[:：]\s*)[^\s,，;；]+/g, "$1[已隐去]");
function buildContext(rows, question, cats, budget = 45e3) {
  var _a;
  if (!rows.length) return { text: "（还没有任何记录）", sent: 0 };
  const q = clean(question).toLowerCase(), term = termOf(q), tokens = [...tokensOf(q.replace(/\s/g, "")), ...(term || []).map((s2) => s2.toLowerCase())];
  const cat = classify(q);
  const index = "全部记录目录：\n" + rows.slice(0, 300).map((r, i) => `[R${i + 1}] ${r.date} ${cats[r.cat] || ""} ${redact(r.title)}`).join("\n");
  const ranked = rows.map((r, i) => {
    const hay = content(r).toLowerCase();
    return { r, i, s: tokens.filter((w) => hay.includes(w)).length * 3 + (cat !== "other" && r.cat === cat ? 6 : 0) + Math.max(0, 5 - i * 0.5) };
  }).sort((a, b) => b.s - a.s || a.i - b.i);
  let left = budget - index.length;
  const used = [];
  for (const { r, i } of ranked) {
    const its = itemsOf(r);
    const block = redact([
      `[R${i + 1}] ${r.date} · ${cats[r.cat] || ""} · ${r.title}${r.hospital ? " · " + r.hospital : ""}`,
      its.length && "化验项目（项目 | 结果 | 单位 | 参考区间 | 标记）：\n" + its.map((it) => [it.name + (it.code ? ` ${it.code}` : ""), it.value, it.unit, it.range, words[it.flag] || (judge(it) ? `${words[judge(it)]}（按区间计算）` : ""), it.check && "待核对"].filter((x) => x !== "" && x != null).join(" | ")).join("\n"),
      r.conclusion && "报告结论：" + r.conclusion,
      r.advice && "报告建议：" + r.advice,
      r.note && "医生嘱咐与家人笔记：" + r.note,
      r.text && "报告全文：\n" + r.text.slice(0, 6e3) + (r.text.length > 6e3 ? "\n（全文过长，后面未附）" : ""),
      !r.text && !r.note && !its.length && "（只有附件，没有文字）",
      ((_a = r.warnings) == null ? void 0 : _a.length) && "待核对：" + r.warnings.join(" ").slice(0, 300)
    ].filter(Boolean).join("\n"));
    if (block.length > left) continue;
    left -= block.length;
    used.push([i, block]);
  }
  used.sort((a, b) => a[0] - b[0]);
  return { text: index + "\n\n详细内容：\n\n" + used.map((u) => u[1]).join("\n\n") + (used.length < rows.length ? `

（共 ${rows.length} 条记录，本次附上与问题最相关的 ${used.length} 条详情）` : ""), sent: used.length };
}
var nums = (s2) => (clean(s2).replace(/\[R\d+\]/g, " ").match(/\d+(?:\.\d+)?/g) || []).map((n) => String(+n));
function audit(text, context, question, count, wide = false) {
  const cited = [...new Set([...text.matchAll(/R(\d+)/g)].map((m) => +m[1]))].filter((n) => n >= 1 && n <= count);
  const known = new Set(nums(context.replace(/\[R\d+\]/g, " ") + " " + question));
  const facts = (wide ? text.split("\n").filter((l) => /\[R\d/.test(l)).join("\n").replace(/\[ref_\d+\]/g, " ") : text).replace(/一般来说[\s\S]*/, "").replace(/(^|\n)\s*\d+[.、)]\s*/g, "$1");
  const odd = [...new Set(nums(facts))].filter((n) => !known.has(n) && !(Number.isInteger(+n) && +n <= 20) && n !== "120");
  return { refs: cited.map((n) => n - 1), odd, uncited: !wide && !cited.length && !/没有找到|未找到|请立即|120/.test(text) };
}
function unpack(raw) {
  const i = raw.indexOf(""), list = [];
  let text = i < 0 ? raw : raw.slice(0, i);
  try {
    for (const s2 of JSON.parse(raw.slice(i + 1))) if (i >= 0 && /^https?:\/\/[^\s"'<>]+$/.test(s2.url)) list.push({ n: +s2.n, title: String(s2.title || s2.site || s2.url), site: String(s2.site || ""), url: s2.url });
  } catch (e) {
  }
  text = text.replace(/\*\*/g, "").replace(/\[ref_(\d+)\]/g, (m, n) => i < 0 || list.some((s2) => s2.n === +n) ? m : "").trim();
  return { text, sources: list.filter((s2) => text.includes(`[ref_${s2.n}]`)) };
}
var unmark = (t) => t.replace(/\[ref_\d+\]/g, "");

// src/lib/normalize.js
var s = (v, n = 200) => v == null || typeof v === "object" ? "" : String(v).trim().slice(0, n);
function normalize(j) {
  const flag = (f) => /^(high|h|↑|偏高)$/i.test(f) ? "high" : /^(low|l|↓|偏低)$/i.test(f) ? "low" : f && !/^(normal|正常|-)$/i.test(f) ? "abnormal" : "";
  return {
    category: types[j.category] ? j.category : "other",
    title: s(j.title, 120),
    date: validDate(s(j.examDate)) ? s(j.examDate) : "",
    hospital: [s(j.hospital, 80), s(j.department, 38)].filter(Boolean).join(" "),
    text: s(j.text, 6e4),
    conclusion: s(j.conclusion, 5e3),
    advice: s(j.advice, 3e3),
    items: (Array.isArray(j.items) ? j.items : []).slice(0, 300).map((i) => ({ name: s(i == null ? void 0 : i.name, 80), code: s(i == null ? void 0 : i.code, 20), value: s(i == null ? void 0 : i.value, 80), unit: s(i == null ? void 0 : i.unit, 30), range: s(i == null ? void 0 : i.range, 80), flag: flag(s(i == null ? void 0 : i.flag, 20)) })).filter((i) => i.name),
    unclear: (Array.isArray(j.unclear) ? j.unclear : []).map((x) => s(x)).filter(Boolean).slice(0, 10)
  };
}
