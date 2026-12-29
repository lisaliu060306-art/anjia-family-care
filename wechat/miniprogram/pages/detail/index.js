const S = require('../../store'), L = S.L, { lab } = require('../../parts')

Page(S.page({
  data: { r: null, full: false },
  onLoad(q) { this.id = q.id },
  paint() {
    const r = S.doc.records.find(x => x.id === this.id)
    if (!r) return this.gone || wx.navigateBack()
    const a = L.analyze(r), items = L.itemsOf(r), who = S.doc.people.find(p => p.id === r.owner)
    this.r = r
    this.setData({ r: {
      title: r.title, date: r.date, hospital: r.hospital, text: r.text, note: r.note, warnings: r.warnings || [], art: S.art(r.cat), bg: S.tile(r.cat), who: who ? who.name : '', cat: S.cats()[r.cat] || '其他检查',
      files: r.files.map(f => ({ id: f.id, name: f.name, kb: S.size(f.size) })), items: items.map(lab), todo: items.filter(i => i.check).length,
      summary: a.summary, focus: a.focus, flags: a.flags, marked: items.length ? items.filter(i => L.state(i) || L.positive(i)).map(i => i.name + (L.positive(i) ? '阳性' : L.words[L.state(i)])).join('、') : '',
    } })
  },
  file(e) { S.show(this.r.files[e.currentTarget.dataset.i]) },
  toggle() { this.setData({ full: !this.data.full }) },
  edit() { wx.navigateTo({ url: '/pages/editor/index?id=' + this.id }) },
  ask() { S.pid = this.r.owner; S.scope = this.id; wx.switchTab({ url: '/pages/chat/index' }) },
  async remove() {
    if (!await S.confirm('永久删除此记录及其全部附件？此操作无法撤销。')) return
    this.gone = true
    try { await S.save({ ...S.doc, records: S.doc.records.filter(x => x.id !== this.id) }, [], this.r.files.map(f => f.id)); wx.navigateBack() } catch (e) { this.gone = false; S.alert(e.message) }
  },
}))
