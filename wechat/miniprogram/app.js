const store = require('./store')

App({
  onLaunch() {
    if (wx.cloud) wx.cloud.init({ traceUser: false })
    store.boot()
  },
  onHide() { this.left = Date.now() },
  onShow() { if (this.left && Date.now() - this.left > 9e5) store.idle() },
})
