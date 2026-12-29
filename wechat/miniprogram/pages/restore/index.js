const S = require('../../store')

Page({
  data: { keep: true, busy: false, name: '', percent: 0, error: '' },
  set(e) { this.pw = e.detail.value },
  remember(e) { this.setData({ keep: e.detail.value }) },
  async choose() {
    try { const { tempFiles: [f] } = await S.api('chooseMessageFile', { count: 1, type: 'file' }); this.f = f; this.setData({ name: f.name, error: '' }) } catch (e) { if (!/cancel/i.test(e.message)) this.setData({ error: '没有拿到文件，请再试一次。' }) }
  },
  cancel() { wx.navigateBack() },
  async go() {
    if (this.data.busy || !this.f) return
    if (S.phase !== 'new' && !await S.confirm('用备份替换这台手机上现有的全部档案？此操作无法撤销。')) return
    this.setData({ busy: true, percent: 0, error: '' })
    try {
      await S.restore(this.f.path, this.f.size, this.pw, this.data.keep, p => { const n = Math.floor(p * 100); if (n >= this.data.percent + 5) this.setData({ percent: n }) })
      wx.showToast({ title: '已恢复', icon: 'success' }); wx.switchTab({ url: '/pages/home/index' })
    } catch (e) { this.setData({ error: e.message, busy: false }) }
  },
})
