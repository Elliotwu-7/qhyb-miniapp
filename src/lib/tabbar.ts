import { t } from './i18n'
import { themeMode } from './theme'

type CustomTabBarInstance = {
  setData?: (patch: Record<string, unknown>) => void
}

function activeTabBar(): CustomTabBarInstance | null {
  let pages: Array<{ getTabBar?: () => CustomTabBarInstance }> = []
  let cur: { getTabBar?: () => CustomTabBarInstance } | undefined
  try {
    pages = getCurrentPages() as Array<{ getTabBar?: () => CustomTabBarInstance }>
    cur = pages[pages.length - 1]
    if (cur && typeof cur.getTabBar === 'function') {
      return cur.getTabBar() || null
    }
  } catch {
    /* H5 或非微信平台没有 getTabBar */
  }
  return null
}

/** 同步微信原生自定义毛玻璃底栏的选中项、语言与深浅主题。 */
export function syncTabBar(selected?: number) {
  const bar = activeTabBar()
  if (!bar || typeof bar.setData !== 'function') return
  const patch: Record<string, unknown> = {
    dark: themeMode.value === 'dark',
    list: [
      { pagePath: '/pages/index/index', text: t('tab.search'), icon: 'search' },
      { pagePath: '/pages/me/me', text: t('tab.me'), icon: 'me' },
    ],
  }
  if (typeof selected === 'number') patch.selected = selected
  bar.setData(patch)
}

/** 抽屉弹起时隐藏自定义底栏，关闭时恢复。 */
export function setTabBarHidden(hidden: boolean) {
  const bar = activeTabBar()
  if (!bar || typeof bar.setData !== 'function') return
  bar.setData({ hidden })
}
