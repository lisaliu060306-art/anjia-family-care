const S = require('../../store')

Page(S.page({
  data: { n: '', list: [] },
  paint() { this.setData({ list: Object.entries(S.doc.custom).map(([id, name]) => ({ id, name, used: S.doc.records.some(r => r.cat === id) })) }) },
  type(e) { this.data.n = e.detail.value },
  async keep(custom) { try { if (await S.save({ ...S.doc, custom })) this.setData({ n: '' }) } catch (e) { S.alert(e.message) } this.paint() },
  add() { const n = this.data.n.trim(); if (!n || Object.values(S.cats()).includes(n)) return S.alert('请输入一个新的分类名称。'); this.keep({ ...S.doc.custom, [S.uid()]: n }) },
  remove(e) { const c = { ...S.doc.custom }; delete c[e.currentTarget.dataset.id]; this.keep(c) },
}))
