<script setup lang="ts">
import { onLaunch, onShow } from '@dcloudio/uni-app'
import { bootLocale } from './lib/i18n'
import { restoreSession } from './lib/session'
import { applyChrome, bootTheme } from './lib/theme'
import { watchPrivacy } from './lib/privacy'
import { loadRemoteConfig } from './lib/remoteConfig'
import { loadSearchTerms } from './lib/search-terms'

onLaunch(() => {
  bootLocale()
  bootTheme()
  watchPrivacy()
  void restoreSession()
  void loadRemoteConfig()
})

onShow(() => {
  applyChrome()
  void loadSearchTerms()
  void loadRemoteConfig()
})
</script>

<style lang="scss">
@import './styles/yb.scss';
</style>
