const S = require('../../store')

Page({
  data: { keep: true, see: false, busy: false, percent: 0, error: '' },
  pw: '', again: '',
  async onLoad(q) {
    this.setData({ create: !!q.create })
    if (q.create) wx.setNavigationBarTitle({ title: '设置档案密码' })
    await S.ready
    if (!q.create && S.phase === 'open') wx.switchTab({ url: '/pages/home/index' })
  },
  set(e) { this[e.currentTarget.dataset.k] = e.detail.value; if (this.data.error) this.setData({ error: '' }) },
  eye() { this.setData({ see: !this.data.see }) },
  remember(e) { this.setData({ keep: e.detail.value }) },
  restore() { wx.navigateTo({ url: '/pages/restore/index' }) },
  async go() {
    const { busy, create, keep } = this.data
    if (busy) return
    if (create && this.pw !== this.again) return this.setData({ error: '两次输入的密码不同。' })
    this.setData({ busy: true, percent: 0, error: '' })
    const progress = p => { const n = Math.floor(p * 100); if (n >= this.data.percent + 5) this.setData({ percent: n }) }
    try {
      if (create) { const w = await S.create(this.pw, keep, progress); this.done = true; wx.navigateBack({ success: () => w.done(true) }) }
      else { await S.unlock(this.pw, keep, progress); wx.switchTab({ url: '/pages/home/index' }) }
    } catch (e) { this.setData({ error: e.message, busy: false }) }
  },
  onUnload() { if (this.data.create && !this.done) S.backOut() },
})
