const S = require('../../store'), L = S.L, ai = require('../../ai'), { lab } = require('../../parts')
const PIC = /\.(jpe?g|png|webp|heic|heif|bmp)$/i

Page(S.page({
  data: { r: { files: [], warnings: [] }, items: [], people: [], catNames: [], busy: '' },
  onLoad(q) { this.q = q },
  start() {
    const old = S.doc.records.find(r => r.id === this.q.id), visit = !!this.q.visit || !!old && old.cat === 'visit', p = S.person()
    this.old = old
    const r = old ? { ...old, conclusion: [old.conclusion, old.advice].filter(Boolean).join('\n'), advice: '', files: [...old.files], warnings: old.warnings || [] }
      : { id: S.uid(), owner: p.id, cat: visit ? 'visit' : this.q.cat || 'other', title: '', date: S.today(), hospital: '', text: '', note: '', conclusion: '', advice: '', files: [], warnings: [] }
    this.manual = new Set(old ? ['date', 'cat', 'hospital', 'title'] : this.q.cat ? ['cat'] : [])
    this.rowsOf(old ? L.itemsOf(old) : [])
    const cats = Object.entries(S.cats()).filter(([k]) => k !== 'visit')
    this.catIds = cats.map(c => c[0])
    this.setData({ r, visit, editing: !!old, people: S.doc.people, ownerAt: Math.max(0, S.doc.people.findIndex(m => m.id === r.owner)), catNames: cats.map(c => c[1]), today: S.today() })
    wx.setNavigationBarTitle({ title: old ? '编辑记录' : visit ? '写就诊笔记' : '上传检查报告' })
    this.sync()
  },
  paint() { if (!this.started) { this.started = true; this.start() } this.setData({ ai: S.ai() }) },
  sync() { const { r } = this.data; this.setData({ catAt: Math.max(0, this.catIds.indexOf(r.cat)), auto: r.cat === 'other' && !this.old && !r.files.length && !r.text && !this.manual.has('cat') }) },
  patch(o) {
    this.guard()
    this.setData(Object.fromEntries(Object.entries(o).map(([k, v]) => ['r.' + k, v]))); this.sync()
  },
  guard() { if (!this.dirty) { this.dirty = true; if (wx.enableAlertBeforeUnload) wx.enableAlertBeforeUnload({ message: '放弃本次未保存的修改？' }) } },
  settings() { wx.navigateTo({ url: '/pages/settings/index' }) },

  owner(e) { this.setData({ ownerAt: +e.detail.value }); this.patch({ owner: S.doc.people[e.detail.value].id }) },
  cat(e) { this.manual.add('cat'); this.patch({ cat: this.catIds[e.detail.value] }) },
  set(e) { const { k } = e.currentTarget.dataset; this.manual.add(k); this.guard(); if (k === 'date') this.patch({ date: e.detail.value }); else this.data.r[k] = e.detail.value },
  words(e) {
    this.guard(); const text = this.data.r.text = e.detail.value
    if (!this.data.r.files.length) { clearTimeout(this.t); this.t = setTimeout(() => { this.rowsOf(L.parseItems(text)); this.patch(this.suggest(text, [])) }, 600) }
  },
  /** Fills in only what the person has not set by hand. */
  suggest(text, files, got = {}) {
    const out = {}, m = this.manual, custom = S.doc.custom, names = files.map(f => f.name).join(' ')
    if (!m.has('cat')) { const own = L.classify(text + ' ' + (got.title || ''), custom), guess = L.classify(text, custom); out.cat = custom[own] ? own : got.category || (guess === 'other' ? L.classify(names, custom) : guess) }
    if (!m.has('date')) out.date = got.date || L.dateOf(text) || S.today()
    if (!m.has('hospital')) out.hospital = got.hospital || L.hospital(text)
    if (!m.has('title') && got.title) out.title = got.title
    return out
  },

  // ---- lab rows
  rowsOf(items) { this.n = this.n || 0; const list = items.map(i => ({ ...lab(i), k: i.k || ++this.n })); this.setData({ items: list, todo: list.filter(i => i.check).length }) },
  cell(e) {
    const { i, k } = e.currentTarget.dataset, it = this.data.items[i]
    this.guard()
    if (it[k] === e.detail.value) return
    Object.assign(it, { [k]: e.detail.value, check: '', unsure: undefined }, k === 'value' || k === 'range' ? { flag: '' } : {})
    this.changedRow = true
  },
  settle() { if (this.changedRow) { this.changedRow = false; this.rowsOf(this.data.items) } },
  cut(e) { this.guard(); this.rowsOf(this.data.items.filter((_, i) => i !== e.currentTarget.dataset.i)) },
  more() { this.guard(); this.rowsOf([...this.data.items, { name: '', code: '', value: '', unit: '', range: '', flag: '', check: '' }]) },
  allGood() { this.guard(); this.rowsOf(this.data.items.map(i => ({ ...i, check: '', unsure: undefined }))) },

  // ---- attachments
  camera() { this.media(['camera']) }, album() { this.media(['album']) },
  async media(sourceType) {
    try {
      const { tempFiles } = await S.api('chooseMedia', { count: Math.min(9, 20 - this.data.r.files.length), mediaType: ['image'], sourceType, sizeType: ['original'], camera: 'back' })
      this.add(tempFiles.map((f, i) => ({ path: f.tempFilePath, size: f.size, name: '报告照片-' + S.today() + '-' + (this.data.r.files.length + i + 1) + (f.tempFilePath.match(/\.\w+$/) || ['.jpg'])[0] })))
    } catch (e) { this.refused(e) }
  },
  async chatFile() {
    try { const { tempFiles } = await S.api('chooseMessageFile', { count: 9, type: 'all' }); this.add(tempFiles.map(f => ({ path: f.path, size: f.size, name: f.name }))) } catch (e) { this.refused(e) }
  },
  refused(e) {
    if (/cancel/i.test(e.message)) return
    S.alert(/privacy|scope is not declared/i.test(e.message) ? '小程序后台还没有填写「用户隐私保护指引」，微信不允许选照片。请在后台补上后再试。' : /auth|permission/i.test(e.message) ? '微信没有相机或相册权限，请在手机设置里打开。' : '没有拿到文件，请再试一次。')
  },
  async add(incoming) {
    if (!incoming.length || this.data.busy) return
    if (incoming.some(f => !PIC.test(f.name) && !/\.(pdf|txt|dcm)$/i.test(f.name))) return S.alert('请选择照片、PDF 或 TXT。')
    if (incoming.some(f => !f.size || f.size > 20971520)) return S.alert('文件为空或超过 20 MB。')
    if (this.data.r.files.length + incoming.length > 20) return S.alert('一次检查最多添加 20 个附件。')
    const list = incoming.map(f => ({ id: S.uid(), type: /\.pdf$/i.test(f.name) ? 'application/pdf' : /\.txt$/i.test(f.name) ? 'text/plain' : /\.dcm$/i.test(f.name) ? 'application/dicom' : 'image/' + (/\.png$/i.test(f.name) ? 'png' : 'jpeg'), ...f }))
    this.setData({ busy: '正在准备照片…' })
    try {
      for (const f of list) {
        // Phone photos are huge and the space is limited; this size still keeps small print readable.
        if (PIC.test(f.name) && (f.size > 2.5e6 || /\.hei[cf]$/i.test(f.name))) Object.assign(f, { path: await ai.shrink(f.path), type: 'image/jpeg', name: f.name.replace(/\.\w+$/, '.jpg') })
        f.size = await S.bytes(f.path)
      }
    } catch (e) { return S.alert('有照片打不开，请换一张或重新拍。') } finally { this.setData({ busy: '' }) }
    const files = [...this.data.r.files, ...list]
    this.patch({ files })
    await this.read(list, files, this.data.r, this.data.items)
  },
  async read(list, files, base, items) {
    const run = this.run = {}, live = () => this.run === run && !this.closed, warnings = [], pages = []
    try {
      for (const [i, f] of list.entries()) {
        const head = `附件 ${i + 1}/${list.length}`
        if (/\.txt$/i.test(f.name)) { pages.push({ text: S.text(await S.original(f)), items: null }); continue }
        if (/\.dcm$/i.test(f.name)) { warnings.push('DICOM 原片仅归档，可另附医院的报告。'); continue }
        if (/\.pdf$/i.test(f.name)) { warnings.push(head + '：小程序还不能自动读 PDF。原件会照常保存；想自动识别，请把 PDF 截图后上传。'); continue }
        if (!S.ai() || this.data.r.cat === 'photo') continue
        this.setData({ busy: head + ' · AI 精读中，约需半分钟…' })
        try { const got = await ai.scan(await S.copyOut(f)); if (!live()) return; pages.push(got); warnings.push(...got.warn.map(w => head + '：' + w)) } catch (e) { if (!live()) return; warnings.push(head + ' 没有识别成功。' + e.message) }
      }
      if (!live()) return
      const pick = k => pages.map(p => p[k]).find(Boolean) || '', join = k => [...new Set([base[k], ...pages.map(p => p[k])].filter(Boolean))].join('\n')
      const text = L.clean([base.text, ...pages.map(p => p.text)].filter(Boolean).join('\n\n')).slice(0, 1e5), seen = new Set()
      const rows = [...items, ...pages.flatMap(p => p.items || L.parseItems(p.text))].filter(i => { const k = [i.name, i.value, i.unit, i.range].join('|'); return !seen.has(k) && seen.add(k) })
      this.rowsOf(rows)
      this.patch({ text, conclusion: [join('conclusion'), ...pages.map(p => p.advice)].filter(Boolean).join('\n'), warnings: [...new Set([...(base.warnings || []), ...warnings])],
        ...(pages.length ? this.suggest(text, files, { title: pick('title'), date: pick('date'), hospital: pick('hospital'), category: pages.map(p => p.category).find(c => c && c !== 'other') || '' }) : {}) })
    } catch (e) { if (live()) this.patch({ warnings: ['识别未完成，请手动填写。'] }) } finally { if (live()) this.setData({ busy: '' }) }
  },
  stop() { this.run = null; this.setData({ busy: '' }); this.patch({ warnings: ['已停止识别，请手动填写。'] }) },
  async again() {
    if (!await S.confirm('重新识别会替换现有的报告文字和化验项目，医生嘱咐不受影响。继续？')) return
    const { r } = this.data
    this.read(r.files, r.files, { warnings: [] }, [])
  },
  view(e) { S.show(this.data.r.files[e.currentTarget.dataset.i]) },
  async drop(e) {
    if (this.data.busy || (this.data.r.text.trim() && !await S.confirm('已提取的文字会保留，请手动核对和修改。继续移除附件？'))) return
    const files = this.data.r.files.filter((_, i) => i !== e.currentTarget.dataset.i)
    this.patch({ files, warnings: files.length ? this.data.r.warnings : [] })
  },

  cancel() { wx.navigateBack() },
  onUnload() { this.closed = true; clearTimeout(this.t) },
  async save() {
    const { r, busy, saving, visit } = this.data
    if (busy || saving) return
    const items = this.data.items.filter(i => i.name.trim() || i.value.trim()).map(({ st, word, k, ...i }) => i)
    if (visit ? !r.note.trim() : !r.files.length && !r.text.trim() && !r.note.trim() && !items.length) return S.alert(visit ? '请写下医生说了什么。' : '请添加附件或填写内容。')
    const adds = r.files.filter(f => f.path), files = r.files.map(({ path, ...f }) => f), removed = (this.old ? this.old.files : []).filter(f => !files.some(x => x.id === f.id)).map(f => f.id)
    const item = { ...r, items: items.length ? items : undefined, files, updated: Date.now(), title: r.title.trim() || S.cats()[r.cat] || '其他检查' }
    item.a = L.analyze(item)
    this.setData({ saving: true })
    try {
      const done = await S.save({ ...S.doc, records: [item, ...S.doc.records.filter(x => x.id !== r.id)] }, adds, removed)
      if (!done) return
      if (wx.disableAlertBeforeUnload) wx.disableAlertBeforeUnload()
      S.pid = item.owner
      this.old ? wx.navigateBack() : wx.redirectTo({ url: '/pages/detail/index?id=' + r.id })
    } catch (e) { S.alert(e.message) } finally { this.setData({ saving: false }) }
  },
}))
