const S = require('../../store'), L = S.L

Page(S.tab({
  data: { list: [], people: [], p: {}, q: '', order: 0, orders: ['最新在前', '最早在前'], catNames: ['全部分类'], catAt: 0 },
  paint() {
    const cats = S.cats(), ids = ['', ...Object.keys(cats)], q = this.data.q.trim().toLowerCase()
    const list = S.rows().filter(r => (!S.filter || S.filter === r.cat) && (!q || (L.content(r) + cats[r.cat]).toLowerCase().includes(q)))
    if (this.data.order) list.reverse()
    this.ids = ids
    this.setData({ ...this.members(), list: list.map(S.row), catNames: ['全部分类', ...Object.values(cats)], catAt: Math.max(0, ids.indexOf(S.filter)), title: cats[S.filter] || '全部记录', filtered: !!(q || S.filter) })
  },
  changed() { this.setData({ q: '' }) },
  type(e) { this.data.q = e.detail.value; this.paint() },
  choose(e) { S.filter = this.ids[e.detail.value]; this.paint() },
  sort(e) { this.data.order = +e.detail.value; this.setData({ order: this.data.order }); this.paint() },
  reset() { S.filter = ''; this.setData({ q: '' }); this.paint() },
}))
