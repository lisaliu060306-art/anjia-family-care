// What to suggest depends on whether the AI is on.
const LOCAL = ['最近做了哪些检查？', '上次医生说了什么？', '哪些项目有异常标记？', '对比最近两次血常规', '复诊时可以问医生什么？']
const SMART = ['最近总是头晕，可能是什么原因？', '贫血平时吃什么好？', '感冒药和降压药能一起吃吗？', '哪些项目有异常标记？', '对比最近两次血常规', '复诊时可以问医生什么？']
const S = require('../../store'), L = S.L, ai = require('../../ai')

Page(S.tab({
  data: { log: [], people: [], p: {}, q: '', cloud: false, scopes: ['全部记录'], scopeAt: 0, at: '', prompts: LOCAL },
  paint() {
    const rows = S.rows(), on = S.ai(), mark = S.pid + '|' + S.scope
    if (this.mark && this.mark !== mark) this.clear()
    this.mark = mark
    this.ids = ['', ...rows.map(r => r.id)]
    this.setData({ ...this.members(), ai: on, cloud: on && !this.local, prompts: on && !this.local ? SMART : LOCAL, scopes: ['全部记录', ...rows.map(r => r.date + ' ' + r.title)], scopeAt: Math.max(0, this.ids.indexOf(S.scope)) })
  },
  clear() { this.run = null; this.setData({ log: [], busy: false }) },
  choose(e) { S.scope = this.ids[e.detail.value]; this.paint() },
  mode() { if (!S.ai()) return this.settings(); this.local = !this.local; this.setData({ cloud: !this.local, prompts: this.local ? LOCAL : SMART }) },
  copy(e) { const url = e.currentTarget.dataset.url; wx.setClipboardData({ data: url, success: () => wx.showToast({ title: '网址已复制', icon: 'none' }), fail: () => wx.showModal({ title: '资料网址', content: url, showCancel: false }) }) },
  type(e) { this.data.q = e.detail.value },
  prompt(e) { this.ask(e.currentTarget.dataset.q) },
  send() { this.ask(this.data.q) },
  put(log) { this.setData({ log, at: '' }, () => this.setData({ at: 'end' })) },
  plain(a, o = {}) { const rows = S.rows(); return { label: '安安 · 档案检索', ...o, raw: a.text, parts: [{ t: a.text }], refs: (a.refs || []).map(id => rows.find(r => r.id === id)).filter(Boolean).map(r => ({ id: r.id, t: r.date + ' · ' + r.title })) } },
  need() { return this.plain({ text: L.NEEDS_AI }, { need: true, label: '提示' }) },
  async ask(input) {
    const question = input.trim().slice(0, 1000)
    if (!question || this.data.busy) return
    this.setData({ q: '' }); this.data.q = ''
    const before = this.data.log, base = [...before, { user: question }], p = S.person()
    const rows = S.rows(), pool = S.scope ? rows.filter(r => r.id === S.scope) : rows
    if (L.urgent(question)) { base.push(this.plain({ text: L.URGENT }, { urgent: true, label: '紧急情况' })); if (!this.data.cloud) return this.put([...base, this.need()]) }
    const other = S.doc.people.find(m => m.id !== p.id && m.name.length > 1 && question.includes(m.name) && !p.name.includes(m.name))
    if (other) return this.put([...base, this.plain({ text: `当前仅查看${p.name}的档案。如需查询${other.name}，请先在上方切换家人。` })])
    const local = () => this.plain(L.answer(question, pool, S.doc.custom))
    if (!this.data.cloud) return this.put([...base, ...(L.needsAi(question) ? [this.need(), ...(pool.length ? [local()] : [])] : [local()])])

    const run = this.run = {}
    this.setData({ busy: true }); this.put([...base, { live: true, label: '安安 · AI' }])
    try {
      const turns = before.filter(m => m.user || m.ai), said = turns.filter(m => m.user), last = said.length ? said[said.length - 1].user : ''
      const context = L.buildContext(pool, question.length < 14 ? question + ' ' + last : question, S.cats(), 25000).text
      const history = turns.map(m => ({ role: m.user ? 'user' : 'assistant', content: m.user || L.unmark(m.raw) })).slice(-8).map(m => ({ ...m, content: m.content.slice(0, 1500) }))
      while (history.length && history[history.length - 1].role === 'user') history.pop()
      const web = L.general(question), { text, sources } = await ai.chat({ question: L.redact(question), web, context, history, person: p.name })
      if (this.run !== run) return
      const chk = L.audit(text, context, [question, ...history.map(h => h.content)].join(' '), pool.length, web)
      const parts = []
      for (const s of text.split(/(\[R\d+(?:[,，、]\s*R\d+)*\]|\[ref_\d+\])/)) {
        const w = s.match(/^\[ref_(\d+)\]$/), from = w && sources.find(x => x.n === +w[1])
        if (w) { if (from) parts.push({ t: '网' + w[1], url: from.url }); continue }
        if (!/^\[R\d/.test(s)) { if (s) parts.push({ t: s }); continue }
        for (const m of s.matchAll(/R(\d+)/g)) if (pool[m[1] - 1]) parts.push({ t: m[1], id: pool[m[1] - 1].id })
      }
      this.put([...base, { ai: true, label: web ? '安安 · AI 回答，不能代替医生诊断' : '安安 · AI 回答，请核对原文', sources: sources.map(x => ({ url: x.url, t: `网${x.n} · ${x.site ? x.site + ' · ' : ''}${x.title}` })), raw: text, parts, odd: chk.odd.slice(0, 8).join('、'), uncited: chk.uncited, refs: chk.refs.map(i => ({ id: pool[i].id, t: `${i + 1} · ${pool[i].date} · ${pool[i].title}` })) }])
    } catch (e) {
      if (this.run === run) this.put([...base, this.plain({ text: e.message + '以下改为本机检索结果。' }, { warn: true, label: '提示' }), local()])
    } finally { if (this.run === run) this.setData({ busy: false }) }
  },
}))
