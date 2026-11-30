<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow, onUnload, onReachBottom } from '@dcloudio/uni-app'
import { mpKgSymptomLabs, type KgSymptomLab } from '../../lib/api'
import HomePill from '../../components/HomePill.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import LoadingBar from '../../components/LoadingBar.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import YbIcon from '../../components/YbIcon.vue'
import { routeValue } from '../../lib/route'
import { pinnedCatalogVersion } from '../../lib/nhcSpec'
import { localeClass, t } from '../../lib/i18n'
import { applyChrome, themeMode } from '../../lib/theme'
import { useContentTranslation } from '../../lib/content'

const query = ref('')
const focused = ref(false)
const items = ref<KgSymptomLab[]>([])
const matched = ref<string[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const searched = ref(false)
const { ctSoft } = useContentTranslation(true)
const hasMore = ref(false)
const quickSymptoms = ['贫血', '发热', '咳嗽', '胸痛', '黄疸', '水肿', '乏力', '血尿']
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

function pickQuick(word: string) {
  query.value = word
  void run()
}

function clearQuery() {
  query.value = ''
  items.value = []
  matched.value = []
  total.value = 0
  searched.value = false
  error.value = ''
  hasMore.value = false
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
  <view class="yb-page symptom-page wide-data-page" :class="[localeClass, { 'theme-dark': themeMode === 'dark' }]">
    <LocalApiBadge />
    <HomePill />

    <view class="sym-head yb-in">
      <view class="sym-eyebrow">
        <YbIcon name="stethoscope" :size="24" />
        <text>{{ t('kg.title') }}</text>
      </view>
      <view class="sym-title">{{ t('kg.label') }}</view>
    </view>

    <view class="symptom-main">
      <view class="search-box" :class="{ 'is-on': focused }">
        <view class="search-icon"><YbIcon name="search" :size="32" /></view>
        <input
          v-model="query"
          class="search-input"
          :placeholder="t('kg.placeholder')"
          placeholder-class="search-placeholder"
          :aria-label="t('kg.label')"
          maxlength="40"
          confirm-type="search"
          @focus="focused = true"
          @blur="focused = false"
          @confirm="run()"
        />
        <view class="search-clear" :class="{ 'is-hidden': !query }" hover-class="is-press" :hover-stay-time="80" @click="clearQuery">
          <YbIcon name="close" :size="22" />
        </view>
        <button class="sym-submit" hover-class="is-press" :hover-stay-time="80" @click="run()">{{ t('kg.search') }}</button>
      </view>

      <!-- 未检索时提供常见症状快捷药丸 -->
      <view v-if="!searched && !loading" class="sym-quick yb-in yb-in-2">
        <view class="home-block-head">
          <text class="h">常见症状</text>
        </view>
        <view class="chips chips-left">
          <view v-for="w in quickSymptoms" :key="w" class="chip" hover-class="is-press" :hover-stay-time="80" @click="pickQuick(w)">{{ ctSoft(w) }}</view>
        </view>
      </view>

      <view v-if="items.length" class="sym-results yb-in">
        <view class="sym-summary">
          <text v-if="matched.length" class="sym-matched">{{ t('kg.matches', { symptoms: matched.slice(0, 6).map(ctSoft).join('、') }) }}</text>
          <text class="sym-count">{{ t('kg.count', { shown: items.length, total }) }}</text>
        </view>
        <view class="sym-list">
          <view v-for="row in items" :key="row.itemId" class="sym-card" role="button" hover-class="is-press" :hover-stay-time="80" @click="open(row)">
            <view class="sym-card-body">
              <view class="row-main">
                <text class="row-name">{{ ctSoft(row.name) }}</text>
                <text v-if="tierTag(row)" class="tag">{{ tierTag(row) }}</text>
              </view>
              <view class="row-meta">
                <text class="row-code">{{ row.code }}</text>
                <text class="row-sym">{{ ctSoft(row.symptom) }}</text>
              </view>
            </view>
            <view class="sym-arrow"><YbIcon name="chevron-right" :size="26" /></view>
          </view>
        </view>
      </view>

      <LoadingBar v-if="loading" :label="t('kg.loading')" />
      <view v-if="error" class="surface status" role="alert">
        <view class="muted">{{ error }}</view>
        <button class="yb-btn is-ghost retry-btn" @click="run(items.length > 0)">{{ t('kg.retry') }}</button>
      </view>
      <view v-else-if="!loading && searched && !items.length" class="muted pad">{{ t('kg.empty') }}</view>
      <view v-else-if="!loading && !searched" class="muted sym-hint">{{ t('kg.hint') }}</view>
      <button v-if="hasMore && !loading && !error" class="yb-btn is-ghost load-more" @click="run(true)">{{ t('kg.more') }}</button>
    </view>

    <view class="surface symptom-note">
      <view class="note-head">
        <YbIcon name="info" :size="26" />
        <text>说明</text>
      </view>
      <view class="note-body">{{ t('kg.disclaimer') }}</view>
    </view>

    <AdNativeCard placement="search" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.sym-head {
  padding: 6rpx 4rpx 20rpx;
}
.sym-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-teal-soft);
  color: var(--yb-teal);
  font-size: 21rpx;
  font-weight: 700;
}
.sym-title {
  margin-top: 12rpx;
  color: var(--yb-text);
  font-size: 38rpx;
  font-weight: 750;
  line-height: 1.3;
  letter-spacing: -0.02em;
}
.sym-submit {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  min-height: 74rpx;
  margin: 0;
  padding: 0 28rpx;
  border-radius: 999rpx;
  background: var(--yb-primary);
  color: #ffffff;
  font-size: 25rpx;
  font-weight: 650;
  line-height: 1;
}
.sym-submit::after { border: 0; }
.sym-quick {
  margin-top: 26rpx;
}
.sym-results {
  margin-top: 22rpx;
}
.sym-summary {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 0 6rpx 14rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.5;
}
.sym-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}
.sym-card {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 22rpx 24rpx;
  border-radius: 26rpx;
  background: var(--yb-glass);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}
.sym-card-body {
  flex: 1;
  min-width: 0;
}
.row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10rpx;
}
.row-name {
  font-size: 29rpx;
  font-weight: 650;
  color: var(--yb-text);
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.tag {
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 600;
  color: var(--yb-teal);
  background: var(--yb-teal-soft);
}
.row-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10rpx 16rpx;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: var(--yb-text-3);
}
.row-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.row-sym {
  padding: 2rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-2);
}
.sym-arrow {
  flex: none;
  color: var(--yb-text-4);
  display: inline-flex;
  align-items: center;
}
.sym-hint {
  margin-top: 24rpx;
  padding: 0 6rpx;
  font-size: 23rpx;
  line-height: 1.6;
}
.symptom-note {
  margin-top: 28rpx;
}
.note-head {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  color: var(--yb-primary);
  font-size: 24rpx;
  font-weight: 700;
  margin-bottom: 10rpx;
}
.note-body {
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.7;
}
.status {
  margin-top: 24rpx;
  text-align: center;
}
.retry-btn,
.load-more {
  margin-top: 18rpx;
}
</style>
