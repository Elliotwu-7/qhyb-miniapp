Component({
  data: {
    selected: 0,
    dark: false,
    hidden: false,
    list: [
      {
        pagePath: '/pages/index/index',
        text: '查询',
        icon: 'search',
      },
      {
        pagePath: '/pages/me/me',
        text: '我的',
        icon: 'me',
      },
    ],
  },
  lifetimes: {
    attached() {
      let isDark = false
      try {
        isDark = wx.getSystemInfoSync().theme === 'dark'
      } catch (e) {
        isDark = false
      }
      this.setData({ dark: isDark })
      this._themeHandler = (res) => {
        this.setData({ dark: res && res.theme === 'dark' })
      }
      try {
        if (typeof wx.onThemeChange === 'function') {
          wx.onThemeChange(this._themeHandler)
        }
      } catch (e) {
        /* ignore */
      }
    },
    detached() {
      try {
        if (this._themeHandler && typeof wx.offThemeChange === 'function') {
          wx.offThemeChange(this._themeHandler)
        }
      } catch (e) {
        /* ignore */
      }
    },
  },
  methods: {
    switchTab(e) {
      const ds = e.currentTarget.dataset
      const url = ds.path
      const index = Number(ds.index)
      if (index === this.data.selected) return
      wx.switchTab({ url })
    },
  },
})
