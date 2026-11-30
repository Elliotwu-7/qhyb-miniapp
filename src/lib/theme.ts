import { computed, ref } from 'vue'
import { applyLocaleChrome } from './i18n'

export type ThemeMode = 'light' | 'dark'

export const THEME_KEY = 'qhyb.theme'
export const THEME_LIGHT = '#EFF4FC'
export const THEME_LIGHT_BOTTOM = '#F5F7FA'
export const THEME_DARK = '#0F172A'
export const THEME_DARK_BOTTOM = '#0B111E'

function systemDark() {
  try {
    return uni.getSystemInfoSync().theme === 'dark'
  } catch {
    return false
  }
}

const systemIsDark = ref(systemDark())

export const themeMode = computed<ThemeMode>(() => (systemIsDark.value ? 'dark' : 'light'))

const TAB_ROUTES = new Set(['pages/index/index', 'pages/me/me'])

function currentRoute() {
  // 声明在 try 外面：块里的 const 降级成 ES5 时会提升成 var，见 README
  let stack: Array<{ route?: string }> = []
  let cur: { route?: string } | undefined
  try {
    stack = getCurrentPages() as Array<{ route?: string }>
    cur = stack[stack.length - 1]
    return cur?.route || ''
  } catch {
    return ''
  }
}

function callChrome(fn: () => void) {
  try {
    fn()
  } catch {
    /* 该平台没有这个 API；主题是装饰性的，不能打断页面初始化 */
  }
}

export function applyChrome(mode = themeMode.value) {
  const dark = mode === 'dark'
  const topBg = dark ? THEME_DARK : THEME_LIGHT
  const bottomBg = dark ? THEME_DARK_BOTTOM : THEME_LIGHT_BOTTOM
  const front = dark ? '#ffffff' : '#000000'
  callChrome(() =>
    uni.setNavigationBarColor({
      frontColor: front,
      backgroundColor: topBg,
      animation: { duration: 0, timingFunc: 'linear' },
      fail() {},
    }),
  )
  callChrome(() =>
    uni.setBackgroundColor({
      backgroundColor: bottomBg,
      backgroundColorTop: topBg,
      backgroundColorBottom: bottomBg,
      fail() {},
    }),
  )
  applyLocaleChrome()
  const route = currentRoute()
  if (!route || !TAB_ROUTES.has(route)) return
  callChrome(() => {
    const pages = getCurrentPages() as Array<{ getTabBar?: () => { setData?: (patch: Record<string, unknown>) => void } }>
    const cur = pages[pages.length - 1]
    const bar = cur && typeof cur.getTabBar === 'function' ? cur.getTabBar() : null
    if (bar && typeof bar.setData === 'function') bar.setData({ dark })
  })
  callChrome(() =>
    uni.setTabBarStyle({
      color: dark ? '#94a3b8' : '#64748b',
      selectedColor: dark ? '#60a5fa' : '#2563eb',
      backgroundColor: bottomBg,
      // 浅色底栏用 white、深色底栏用 black，让顶边线与同色画布自然融合。
      borderStyle: dark ? 'black' : 'white',
      fail() {},
    }),
  )
}

export function bootTheme() {
  try {
    uni.removeStorageSync(THEME_KEY)
  } catch {
    /* ignore leftover manual pref */
  }
  systemIsDark.value = systemDark()
  applyChrome()
  try {
    uni.onThemeChange((res) => {
      systemIsDark.value = res.theme === 'dark'
      applyChrome()
    })
  } catch {
    /* ignore */
  }
}
