const S = require('../../store')

Page(S.tab({
  data: { list: [], people: [], tiles: [], p: {} },
  paint() {
    const rows = S.rows(), notes = rows.filter(r => r.cat === 'visit').length
    S.filter = ''
    this.setData({
      ...this.members(), notes, reports: rows.length - notes, list: rows.slice(0, 5).map(S.row),
      tiles: Object.entries(S.cats()).filter(([id]) => id !== 'visit').map(([id, name]) => ({ id, name, art: S.art(id), bg: S.tile(id), n: rows.filter(r => r.cat === id).length })),
    })
  },
  editPerson() { wx.navigateTo({ url: '/pages/person/index?id=' + S.person().id }) },
  categories() { wx.navigateTo({ url: '/pages/categories/index' }) },
  category(e) { S.filter = e.currentTarget.dataset.id; wx.switchTab({ url: '/pages/all/index' }) },
  all() { S.filter = ''; wx.switchTab({ url: '/pages/all/index' }) },
}))
