const S = require('../../store')

Page(S.page({
  data: { p: { name: '', avatar: 0, birth: '' } },
  onLoad(q) { this.id = q.id },
  paint() {
    if (this.started) return
    this.started = true
    const p = S.doc.people.find(m => m.id === this.id)
    this.setData({ p: p ? { ...p, birth: p.birth || '' } : { id: S.uid(), name: '', birth: '', avatar: S.doc.people.length % 6 }, editing: !!p, used: S.doc.records.some(r => r.owner === this.id), many: S.doc.people.length > 1 })
    wx.setNavigationBarTitle({ title: p ? '编辑家人' : '添加家人' })
  },
  set(e) { this.data.p[e.currentTarget.dataset.k] = e.detail.value },
  face(e) { this.setData({ 'p.avatar': e.currentTarget.dataset.i }) },
  cancel() { wx.navigateBack() },
  async keep(people, pid) {
    try { if (await S.save({ ...S.doc, people })) { S.pid = pid; S.filter = S.scope = ''; wx.navigateBack() } } catch (e) { S.alert(e.message) }
  },
  save() {
    const { p } = this.data, name = p.name.trim(), birth = String(p.birth || '').trim(), others = S.doc.people.filter(m => m.id !== p.id)
    if (!name || others.some(m => m.name === name)) return S.alert('请使用不同的称呼以便区分。')
    if (birth && (+birth < 1850 || +birth > +S.today().slice(0, 4))) return S.alert('请检查出生年份。')
    const item = { ...p, name, birth: birth || undefined }
    this.keep(this.data.editing ? S.doc.people.map(m => m.id === p.id ? item : m) : [...S.doc.people, item], p.id)
  },
  async remove() {
    if (!await S.confirm('确定移除 ' + this.data.p.name + '？')) return
    const people = S.doc.people.filter(m => m.id !== this.id)
    this.keep(people, people[0].id)
  },
}))
