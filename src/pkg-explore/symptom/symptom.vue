<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow, onUnload, onReachBottom } from '@dcloudio/uni-app'
import { mpKgSymptomLabs, type KgSymptomLab } from '../../lib/api'
import HomePill from '../../components/HomePill.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import LoadingBar from '../../components/LoadingBar.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import { routeValue } from '../../lib/route'
import { pinnedCatalogVersion } from '../../lib/nhcSpec'
import { localeClass, t } from '../../lib/i18n'
import { applyChrome, themeMode } from '../../lib/theme'
import { useContentTranslation } from '../../lib/content'

const query = ref('')
const items = ref<KgSymptomLab[]>([])
const matched = ref<string[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const searched = ref(false)
const { ctSoft } = useContentTranslation(true)
const hasMore = ref(false)
let lastQuery = ''
let seq = 0

async function run(append = false) {
  const q = append ? lastQuery : query.value.trim()
  const mine = ++seq
  error.value = ''
  if (!append) {
    items.value = []
    matched.value = []
    total.value = 0
    searched.value = false
    hasMore.value = false
    lastQuery = q
  }
  loading.value = !!q
  if (!q) return
  let version = ''
  let res: Awaited<ReturnType<typeof mpKgSymptomLabs>> | null = null
  try {
    version = await pinnedCatalogVersion()
    if (mine !== seq) return
    res = await mpKgSymptomLabs(q, 50, version, append ? items.value.length : 0)
    if (mine !== seq) return
    if (res.catalogVersion !== version) throw Error('catalog version mismatch')
    items.value = append ? items.value.concat(res.items || []) : res.items || []
    matched.value = res.symptoms || []
    total.value = res.total || 0
    hasMore.value = Boolean(res.hasMore)
    searched.value = true
  } catch {
    if (mine === seq) error.value = t('kg.failure')
  } finally {
    if (mine === seq) loading.value = false
  }
}

function open(row: KgSymptomLab) {
  uni.navigateTo({ url: `/pages/detail/detail?id=${encodeURIComponent(row.itemId)}` })
}

onLoad((opts) => {
  applyChrome()
  const q = routeValue(opts?.q)
  if (q) {
    query.value = q
    run()
  }
})
onShow(() => applyChrome())
onUnload(() => { seq += 1 })
onReachBottom(() => { if (hasMore.value && !loading.value && !error.value) void run(true) })

function tierTag(row: KgSymptomLab) {
  return row.tier === 'category' ? t('kg.category') : row.tier === 'curated' ? t('kg.curated') : ''
}
</script>

<template>
  <view class="page symptom-page wide-data-page" :class="[localeClass, { 'theme-dark': themeMode === 'dark' }]">
    <LocalApiBadge />
    <HomePill />
    <view class="search-label">{{ t('kg.label') }}</view>
    <view class="search-row">
      <input v-model="query" class="search-input" :placeholder="t('kg.placeholder')" :aria-label="t('kg.label')" maxlength="40" confirm-type="search" @confirm="run()" />
      <button class="yb-btn" hover-class="is-press" :hover-stay-time="80" @click="run()">{{ t('kg.search') }}</button>
    </view>
    <view class="notice symptom-note">{{ t('kg.disclaimer') }}</view>
    <view v-if="items.length">
      <view class="muted">{{ t('kg.matches', { symptoms: matched.slice(0, 6).map(ctSoft).join('、') }) }}</view>
      <view class="muted result-count">{{ t('kg.count', { shown: items.length, total }) }}</view>
      <view v-for="row in items" :key="row.itemId" class="row" role="button" hover-class="is-press" :hover-stay-time="80" @click="open(row)">
        <view class="row-main">
          <text class="row-name">{{ ctSoft(row.name) }}</text>
          <text v-if="tierTag(row)" class="tag">{{ tierTag(row) }}</text>
        </view>
        <text class="row-sub">{{ row.code }} · {{ ctSoft(row.symptom) }}</text>
      </view>
    </view>
    <LoadingBar v-if="loading" :label="t('kg.loading')" />
    <view v-if="error" class="status" role="alert">
      <view class="muted">{{ error }}</view>
      <button class="yb-btn is-ghost" @click="run(items.length > 0)">{{ t('kg.retry') }}</button>
    </view>
    <view v-else-if="!loading && searched && !items.length" class="status muted">{{ t('kg.empty') }}</view>
    <view v-else-if="!loading && !searched" class="status muted">{{ t('kg.hint') }}</view>
    <button v-if="hasMore && !loading && !error" class="yb-btn is-ghost load-more" @click="run(true)">{{ t('kg.more') }}</button>
    <SiteFoot />
  </view>
</template>

<style scoped>
.symptom-page { padding:24rpx; padding-bottom:calc(24rpx + env(safe-area-inset-bottom)); min-height:100vh; box-sizing:border-box; color:var(--yb-text); background:var(--yb-bg); }
.search-label { color:var(--yb-text-2); font-size:26rpx; margin-bottom:12rpx; }
.search-row { display: flex; gap: 16rpx; align-items: center; }
.search-input { flex:1; min-width:0; height:88rpx; padding:0 20rpx; border-radius:12rpx; color:var(--yb-text); border:1rpx solid var(--yb-border); background:var(--yb-surface); }
.search-row .yb-btn { flex:none; min-height:88rpx; margin:0; }
.notice { margin:20rpx 0; padding:20rpx; border-radius:12rpx; font-size:24rpx; line-height:1.8; color:var(--yb-text-2); background:var(--yb-level-track); }
.muted { color:var(--yb-text-3); font-size:24rpx; margin:12rpx 0; line-height:1.8; overflow-wrap:anywhere; }
.row { padding:24rpx 0; min-height:88rpx; box-sizing:border-box; border-bottom:1rpx solid var(--yb-border); }
.row-main { display:flex; flex-wrap:wrap; align-items:center; gap:12rpx; }
.row-name { font-size:30rpx; color:var(--yb-text); overflow-wrap:anywhere; line-height:1.7; max-width:100%; }
.row-sub { display:block; font-size:24rpx; color:var(--yb-text-3); line-height:1.8; overflow-wrap:anywhere; }
.tag { padding:2rpx 12rpx; border-radius:8rpx; font-size:22rpx; color:var(--yb-text-2); background:var(--yb-level-track); }
.status { margin:32rpx 0; }
.load-more { margin:28rpx auto; }
</style>
