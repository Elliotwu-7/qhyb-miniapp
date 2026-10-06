import { ref } from 'vue'
import { QYB_ORIGIN } from './origin'

export const tibetanFontReady = ref(false)
let loading = false

/** Use one consistent Tibetan font; some system fallbacks draw stacked signs tiny. */
export function ensureTibetanFont() {
  if (loading || tibetanFontReady.value || typeof uni.loadFontFace !== 'function') return
  loading = true
  try {
    uni.loadFontFace({
      global: true,
      family: 'QhybTibetan',
      source: `url("${QYB_ORIGIN}/fonts/NotoSerifTibetan-Regular.ttf")`,
      success: () => { tibetanFontReady.value = true; loading = false },
      fail: () => { loading = false },
    })
  } catch {
    loading = false
  }
}
