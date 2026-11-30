<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onLoad, onShareAppMessage, onShareTimeline, onShow, onUnload } from '@dcloudio/uni-app'
import ContentNotice from '../../components/ContentNotice.vue'
import HomePill from '../../components/HomePill.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import YbIcon from '../../components/YbIcon.vue'
import { mpRefItem, mpRefMeta, mpRefSearch, type RefItem, type RefMeta, type RefMetaDataset } from '../../lib/api'
import { localeClass, t } from '../../lib/i18n'
import { REF_PAGE_SIZE, REF_PART_LIMIT, REF_SCOPES, activeDataset, refDetailRows, refFieldLabel, refKindLabel, refScopeClass, refScopeCount, refScopeLabel } from '../../lib/refData'
import { routeValue } from '../../lib/route'
import { enableShare, shareQuery } from '../../lib/share'
import { applyChrome, themeMode } from '../../lib/theme'

const meta = ref<RefMeta | null>(null)
const metaFailed = ref(false)
const scope = ref(REF_SCOPES[0])
const ds = ref('')
const part = ref('')
const text = ref('')
const query = ref('')
const rows = ref<RefItem[]>([])
const total = ref(0)
const listLoading = ref(false)
const listFailed = ref(false)
const moreFailed = ref(false)
let disposed = false
/** 褰撳墠灞曞紑鐨勯偅涓€鏉★細鏄庣粏瑕佸崟鐙棶鎺ュ彛锛屾悳绱㈠寘閲屾病鏈夐暱鏂囨湰銆?*/
const openId = ref('')
const openItem = ref<RefItem | null>(null)
const openLoading = ref(false)
/** 鍙栨槑缁嗙殑璇锋眰搴忓彿锛氭櫄鍥炴潵鐨勬棫璇锋眰涓嶈兘鐩栨帀鏂扮偣寮€鐨勯偅鏉°€?*/
let openRequest = 0
/** 鍙栧垪琛ㄧ殑璇锋眰搴忓彿锛氳繛鐐瑰嚑涓瓫閫夋潯浠舵椂锛屽厛鍙戠殑閭ｆ潯鏅氬洖鏉ヤ笉鑳芥妸鏂扮粨鏋滈《鎺夈€?*/
let listRequest = 0

const scopes = computed(() => (meta.value?.scopeOrder?.length ? meta.value.scopeOrder : REF_SCOPES))
const inScope = computed<RefMetaDataset[]>(() => {
  const list = meta.value?.datasets || []
  return list.filter((row) => !scope.value || row.scope === scope.value)
})
const dataset = computed(() => activeDataset(inScope.value, ds.value))
const parts = computed(() => {
  const map = dataset.value?.parts || {}
  return Object.keys(map).map((name) => ({ name, count: map[name] }))
})
const detailRows = computed(() => refDetailRows(openItem.value))
const hasMore = computed(() => rows.value.length < total.value)

/**
 * 閾炬帴鐩存帴鎸囪繃鏉ョ殑閭ｄ竴鏉′笉涓€瀹氳惤鍦ㄥ綋鍓嶈繖涓€椤?鈥斺€?鐢氳嚦涓嶄竴瀹氬湪褰撳墠绛涢€夎寖鍥村唴銆?
 * 閭ｆ牱瀹冨氨鍙湁鐘舵€併€佹病鏈夊崱鐗囧彲灞曞紑銆傛妸瀹冩彃鍒板垪琛ㄦ渶鍓嶉潰锛屽拰缃戦〉鐗堢殑鍙充晶鏄庣粏涓€鏍风湅寰楄銆?
 */
const listRows = computed(() => {
  const item = openItem.value
  if (!item) return rows.value
  let found = false
  rows.value.forEach((row) => {
    if (row.id === item.id) found = true
  })
  return found ? rows.value : [item].concat(rows.value)
})

/** 娣遍摼閭ｄ竴鏉¤繕娌″彇鍥炴潵鏃讹紝鍒楄〃閲屾病鏈夊畠鐨勫崱鐗囷紝寰楀崟鐙涓€澹般€屾鍦ㄥ彇鏄庣粏銆嶃€?*/
const pendingOutside = computed(() => {
  if (!openId.value || openItem.value || !openLoading.value) return false
  let found = false
  rows.value.forEach((row) => {
    if (row.id === openId.value) found = true
  })
  return !found
})
const failedOutside = computed(() => Boolean(openId.value && !openLoading.value && !openItem.value && !rows.value.some((row) => row.id === openId.value)))

function loadMeta() {
  metaFailed.value = false
  mpRefMeta()
    .then((data) => {
      if (disposed) return
      if (data?.ok) meta.value = data
      else metaFailed.value = true
    })
    .catch(() => {
      if (!disposed) metaFailed.value = true
    })
}

function loadList() {
  listLoading.value = true
  listFailed.value = false
  moreFailed.value = false
  rows.value = []
  total.value = 0
  const version = ++listRequest
  mpRefSearch({ q: query.value, scope: scope.value, ds: ds.value, part: part.value, limit: REF_PAGE_SIZE, offset: 0 })
    .then((data) => {
      if (version !== listRequest) return
      rows.value = data?.items || []
      total.value = data?.total || 0
    })
    .catch(() => {
      if (version !== listRequest) return
      rows.value = []
      total.value = 0
      listFailed.value = true
    })
    .finally(() => {
      if (version === listRequest) listLoading.value = false
    })
}

function loadMore() {
  if (listLoading.value || !hasMore.value) return
  listLoading.value = true
  moreFailed.value = false
  const version = listRequest
  mpRefSearch({ q: query.value, scope: scope.value, ds: ds.value, part: part.value, limit: REF_PAGE_SIZE, offset: rows.value.length })
    .then((data) => {
      // 鏈熼棿鎹簡绛涢€夋潯浠剁殑璇濓紝杩欎竴椤靛凡缁忎笉鏄悓涓€鎵圭粨鏋滀簡锛屼涪鎺夈€?
      if (version !== listRequest) return
      const seen = new Set(rows.value.map((row) => row.id))
      const fresh = (data?.items || []).filter((row) => {
        if (seen.has(row.id)) return false
        seen.add(row.id)
        return true
      })
      rows.value = rows.value.concat(fresh)
      total.value = fresh.length ? data.total : rows.value.length
    })
    .catch(() => {
      if (version === listRequest) moreFailed.value = true
    })
    .finally(() => {
      if (version === listRequest) listLoading.value = false
    })
}

function openRow(row: RefItem) {
  if (openId.value === row.id) {
    openRequest += 1
    openId.value = ''
    openItem.value = null
    openLoading.value = false
    return
  }
  loadOpen(row.id)
}

function loadOpen(id: string) {
  if (!id) return
  openId.value = id
  openItem.value = null
  openLoading.value = true
  const version = ++openRequest
  mpRefItem(id)
    .then((data) => {
      if (version !== openRequest || openId.value !== id) return
      openItem.value = data?.item || null
    })
    .catch(() => {
      if (version !== openRequest || openId.value !== id) return
      openItem.value = null
    })
    .finally(() => {
      if (version === openRequest && openId.value === id) openLoading.value = false
    })
}

function pickScope(next: string) {
  if (next === scope.value) return
  scope.value = next
  ds.value = ''
  part.value = ''
  openId.value = ''
  openItem.value = null
  openRequest += 1
  loadList()
}

function pickDataset(next: string) {
  ds.value = ds.value === next ? '' : next
  part.value = ''
  openId.value = ''
  openItem.value = null
  openRequest += 1
  loadList()
}

function pickPart(next: string) {
  part.value = part.value === next ? '' : next
  openId.value = ''
  openItem.value = null
  openRequest += 1
  loadList()
}

// 杈撳叆闃叉姈锛氭瘡鏁蹭竴涓瓧灏卞彂涓€娆¤姹傦紝鎵嬫満涓婁竴娆℃绱㈣鍑犵櫨姣锛屽垪琛ㄤ細涓€鐩撮棯銆?
let debounce = 0
watch(text, (value) => {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => {
    debounce = 0
    query.value = value.trim()
    openId.value = ''
    openItem.value = null
    openRequest += 1
    loadList()
  }, 300) as unknown as number
})

onLoad((params) => {
  applyChrome()
  enableShare()
  loadMeta()
  const seed = routeValue(params?.ref)
  if (seed) loadOpen(seed)
  loadList()
})

onShow(() => applyChrome())
onUnload(() => { disposed = true; clearTimeout(debounce); openRequest += 1; listRequest += 1 })

const shareTitle = computed(() => {
  if (openItem.value) return t('ref.shareItem', { name: openItem.value.name })
  return t('ref.share')
})

onShareAppMessage(() => ({
  title: shareTitle.value,
  path: `/pkg-docs/ref/ref${openId.value ? `?ref=${encodeURIComponent(openId.value)}` : ''}`,
}))

onShareTimeline(() => ({ title: shareTitle.value, query: shareQuery({ ref: openId.value }) }))
</script>

<template>
  <view class="yb-page ref-page wide-data-page" :class="[{ 'theme-dark': themeMode === 'dark' }, localeClass]">
    <HomePill />
    <LocalApiBadge />
    <view class="ref-head">
      <view class="ref-eyebrow">{{ t('ref.eyebrow') }}</view>
      <view class="ref-title">{{ t('ref.title') }}</view>
      <view class="ref-sub">{{ t('ref.sub') }}</view>
    </view>

    <ContentNotice />

    <view v-if="metaFailed" class="ref-notice">{{ t('ref.metaFailed') }}<button class="yb-btn is-ghost" @click="loadMeta">{{ t('audit.retry') }}</button></view>

    <!-- 閫傜敤鑼冨洿鏄繖涓€椤电殑涓昏酱锛氫笁浠芥潵婧愪簰涓嶅悎骞躲€佷笉鎹㈢畻锛屼篃涓嶄簰鐩告浛浠?-->
    <view class="ref-side-rail">
      <view class="ref-scopes">
      <view
        v-for="name in scopes"
        :key="name"
        class="ref-scope-tab"
        :class="[refScopeClass(name), { 'is-on': scope === name }]"
        hover-class="is-press"
        :hover-stay-time="80"
        @click="pickScope(name)"
      >
        <text class="ref-scope-name">{{ refScopeLabel(name) }}</text>
        <text class="ref-scope-count">{{ refScopeCount(meta, name) }}</text>
      </view>
    </view>

    <view class="ref-search">
      <view class="ref-search-icon"><YbIcon name="search" :size="30" /></view>
      <input v-model="text" class="ref-search-input" type="text" :aria-label="t('ref.searchPlaceholder')" :placeholder="t('ref.searchPlaceholder')" placeholder-class="search-placeholder" confirm-type="search" />
      <view v-if="text" class="ref-search-clear" role="button" :aria-label="t('home.clear')" hover-class="is-press" :hover-stay-time="80" @click="text = ''">
        <YbIcon name="close" :size="22" />
      </view>
    </view>

    <view class="ref-count">{{ listLoading && !rows.length ? t('ref.loading') : t('ref.count', { count: total }) }}</view>

    <view v-if="inScope.length > 1" class="ref-chips ref-dataset-chips">
      <view class="ref-chip" :class="{ 'is-on': !ds }" hover-class="is-press" :hover-stay-time="80" @click="pickDataset('')">{{ t('ref.allDatasets') }}</view>
      <view
        v-for="row in inScope"
        :key="row.key"
        class="ref-chip"
        :class="{ 'is-on': ds === row.key }"
        hover-class="is-press"
        :hover-stay-time="80"
        @click="pickDataset(row.key)"
      >
        {{ row.short }}<text class="ref-chip-count">{{ row.count }}</text>
      </view>
    </view>

    <view v-if="parts.length > 1 && parts.length <= REF_PART_LIMIT" class="ref-chips ref-part-chips">
      <view class="ref-chip" :class="{ 'is-on': !part }" hover-class="is-press" :hover-stay-time="80" @click="pickPart('')">{{ t('ref.allParts') }}</view>
      <view
        v-for="row in parts"
        :key="row.name"
        class="ref-chip"
        :class="{ 'is-on': part === row.name }"
        hover-class="is-press"
        :hover-stay-time="80"
        @click="pickPart(row.name)"
      >
        {{ row.name }}<text class="ref-chip-count">{{ row.count }}</text>
      </view>
    </view>
    </view>

    <view v-if="listFailed" class="ref-notice">{{ t('ref.listFailed') }}<button class="yb-btn is-ghost" @click="loadList">{{ t('audit.retry') }}</button></view>
    <view v-else-if="!rows.length && !listLoading" class="ref-notice">{{ t('ref.empty') }}</view>
    <view v-if="pendingOutside" class="ref-notice">{{ t('ref.detailLoading') }}</view>
    <view v-if="failedOutside" class="ref-notice">{{ t('ref.detailFail') }}<button class="yb-btn is-ghost" @click="loadOpen(openId)">{{ t('audit.retry') }}</button></view>

    <view v-for="row in listRows" :key="row.id" class="ref-card" :class="{ 'ref-first-card': row.id === listRows[0]?.id }">
      <view class="ref-card-main" hover-class="is-press" :hover-stay-time="80" @click="openRow(row)">
        <view class="ref-card-tags">
          <text class="ref-badge" :class="refScopeClass(row.scope)">{{ refScopeLabel(row.scope) }}</text>
          <text class="ref-kind">{{ refKindLabel(row.kind) }}</text>
          <text v-if="row.part" class="ref-part">{{ row.part }}</text>
        </view>
        <view class="ref-name">{{ row.name }}</view>
        <view class="ref-card-meta">
          <text v-if="row.code">{{ t('ref.code') }} {{ row.code }}</text>
          <text v-if="row.form">{{ row.form }}</text>
          <text v-if="row.payClass">{{ row.payClass }}</text>
          <text v-if="row.price">{{ row.price }} {{ t('ref.yuan') }}</text>
        </view>
        <view v-if="row.alias" class="ref-alias">{{ row.alias }}</view>
      </view>

      <view v-if="openId === row.id" class="ref-detail">
        <view v-if="openLoading" class="muted">{{ t('ref.detailLoading') }}</view>
        <template v-else-if="openItem">
          <view class="ref-fields">
            <view class="ref-field"><text class="ref-field-key">{{ t('ref.dataset') }}</text><text class="ref-field-value">{{ openItem.ds }}</text></view>
            <view class="ref-field"><text class="ref-field-key">{{ t('ref.part') }}</text><text class="ref-field-value">{{ openItem.part || '?' }}</text></view>
            <view class="ref-field"><text class="ref-field-key">{{ t('ref.code') }}</text><text class="ref-field-value">{{ openItem.code || '?' }}</text></view>
            <view v-if="openItem.form" class="ref-field"><text class="ref-field-key">{{ t('ref.form') }}</text><text class="ref-field-value">{{ openItem.form }}</text></view>
            <view v-if="openItem.payClass" class="ref-field"><text class="ref-field-key">{{ t('ref.payClass') }}</text><text class="ref-field-value">{{ openItem.payClass }}</text></view>
            <view v-if="openItem.className" class="ref-field"><text class="ref-field-key">{{ t('ref.className') }}</text><text class="ref-field-value">{{ openItem.className }}</text></view>
            <view v-if="openItem.protocol" class="ref-field"><text class="ref-field-key">{{ t('ref.protocol') }}</text><text class="ref-field-value">{{ openItem.protocol }}</text></view>
            <view v-if="openItem.price" class="ref-field"><text class="ref-field-key">{{ t('ref.price') }}</text><text class="ref-field-value">{{ openItem.price }}{{ openItem.unit ? ` / ${openItem.unit}` : '' }}</text></view>
            <view class="ref-field"><text class="ref-field-key">{{ t('ref.status') }}</text><text class="ref-field-value">{{ openItem.status || '?' }}</text></view>
          </view>
          <view v-if="openItem.alias" class="ref-block">
            <view class="ref-block-title">{{ t('ref.alias') }}</view>
            <view class="ref-block-body">{{ openItem.alias }}</view>
          </view>
          <view v-if="openItem.remark" class="ref-block">
            <view class="ref-block-title">{{ t('ref.remark') }}</view>
            <view class="ref-block-body">{{ openItem.remark }}</view>
          </view>
          <view v-for="field in detailRows" :key="field.key" class="ref-block">
            <view class="ref-block-title">{{ refFieldLabel(field.key) }}</view>
            <view class="ref-block-body">{{ field.value }}</view>
          </view>
          <view class="ref-note">{{ t('ref.idNote') }} {{ openItem.id }}</view>
        </template>
        <view v-else class="muted">{{ t('ref.detailFail') }}<button class="yb-btn is-ghost" @click="loadOpen(row.id)">{{ t('audit.retry') }}</button></view>
      </view>
    </view>

    <view v-if="moreFailed" class="ref-notice">{{ t('ref.listFailed') }}</view>
    <view v-if="hasMore && rows.length" class="ref-more" role="button" :aria-disabled="listLoading" hover-class="is-press" :hover-stay-time="80" @click="loadMore">
      {{ listLoading ? t('ref.loading') : t('home.loadMore') }}
    </view>

    <view class="surface">
      <view class="section-label">{{ t('ref.about') }}</view>
      <view class="ref-note">{{ t('ref.aboutBody') }}</view>
      <view v-if="meta && meta.withheldNote" class="ref-note">{{ meta.withheldNote }}</view>
    </view>
    <AdNativeCard placement="search" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.ref-page { padding: 24rpx 28rpx calc(56rpx + env(safe-area-inset-bottom)); }
.ref-head { padding: 6rpx 4rpx 20rpx; }
.ref-eyebrow { color: var(--yb-primary); font-size: 22rpx; font-weight: 700; letter-spacing: .08em; }
.ref-title { margin-top: 8rpx; font-size: 40rpx; font-weight: 750; letter-spacing: -.02em; }
.ref-sub { margin-top: 8rpx; color: var(--yb-text-3); font-size: 23rpx; line-height: 1.5; }
.ref-notice { margin: 0 0 16rpx; padding: 20rpx 24rpx; border: 1rpx solid var(--yb-border); border-radius: 24rpx; background: var(--yb-glass); box-shadow: var(--yb-card-shadow); color: var(--yb-text-3); font-size: 23rpx; line-height: 1.6; }
.ref-scopes { display: flex; gap: 12rpx; margin-bottom: 16rpx; }
.ref-scope-tab { min-width: 0; flex: 1; padding: 18rpx 12rpx 16rpx; border: 1rpx solid var(--yb-border); border-radius: 24rpx; background: var(--yb-glass); box-shadow: var(--yb-card-shadow); text-align: center; }
.ref-scope-name { display: flex; align-items: center; justify-content: center; min-height: 2.6em; color: var(--yb-text-2); font-size: 25rpx; font-weight: 700; line-height: 1.35; overflow-wrap: anywhere; }
.ref-scope-count { display: block; margin-top: 6rpx; color: var(--yb-text-3); font-size: 21rpx; font-variant-numeric: tabular-nums; }
.ref-scope-tab.is-on { border-color: var(--yb-chip-on-border); background: var(--yb-primary-soft); }
.ref-scope-tab.is-on .ref-scope-name { color: var(--yb-primary); }
.ref-scope-tab.is-on.is-cn { background: #e8f0ff; border-color: #b9cdfa; }
.ref-scope-tab.is-on.is-cn .ref-scope-name { color: #1d4ed8; }
.ref-scope-tab.is-on.is-sh { background: #fdeee4; border-color: #f3c9a8; }
.ref-scope-tab.is-on.is-sh .ref-scope-name { color: #c2410c; }
.ref-scope-tab.is-on.is-sd { background: #e3f5ec; border-color: #a9dcc2; }
.ref-scope-tab.is-on.is-sd .ref-scope-name { color: #047857; }
.ref-search { display: flex; align-items: center; gap: 12rpx; margin-bottom: 14rpx; padding: 0 18rpx 0 24rpx; min-height: 88rpx; border: 1.5rpx solid var(--yb-search-border); border-radius: 999rpx; background: var(--yb-search-bg); box-shadow: var(--yb-search-shadow); }
.ref-search-icon { flex: none; display: inline-flex; align-items: center; color: var(--yb-icon-muted); }
.ref-search-input { min-width: 0; flex: 1; height: 78rpx; border: 0; background: transparent; color: var(--yb-text); font-size: 27rpx; }
.ref-search-clear { display: inline-flex; align-items: center; justify-content: center; width: 52rpx; height: 52rpx; flex: none; border-radius: 50%; background: var(--yb-clear-bg); color: var(--yb-text-3); }
.ref-count { margin: 0 6rpx 14rpx; color: var(--yb-text-3); font-size: 22rpx; }
.ref-chips { display: flex; flex-wrap: wrap; gap: 10rpx; margin-bottom: 14rpx; }
.ref-chip { display: inline-flex; align-items: center; box-sizing: border-box; min-height: 64rpx; max-width: 100%; padding: 8rpx 20rpx; border: 1rpx solid var(--yb-border); border-radius: 999rpx; background: var(--yb-glass); color: var(--yb-text-2); font-size: 23rpx; overflow-wrap: anywhere; }
.ref-chip.is-on { border-color: var(--yb-chip-on-border); background: var(--yb-primary-soft); color: var(--yb-primary); font-weight: 700; }
.ref-chip-count { margin-left: 8rpx; color: var(--yb-text-3); font-size: 20rpx; }
.ref-card { margin-bottom: 16rpx; border: 1rpx solid var(--yb-border); border-radius: 26rpx; background: var(--yb-glass); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: var(--yb-card-shadow); overflow: hidden; }
.ref-card-main { padding: 20rpx 22rpx; }
.ref-card-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 10rpx; }
.ref-badge { padding: 4rpx 12rpx; border-radius: 8rpx; font-size: 20rpx; font-weight: 700; }
.ref-badge.is-cn { background: #e8f0ff; color: #1d4ed8; }
.ref-badge.is-sh { background: #fdeee4; color: #c2410c; }
.ref-badge.is-sd { background: #e3f5ec; color: #047857; }
.theme-dark .ref-badge.is-cn { background: #1e2f52; color: #9dbcff; }
.theme-dark .ref-badge.is-sh { background: #3d2617; color: #f0a878; }
.theme-dark .ref-badge.is-sd { background: #14342a; color: #6fd2a6; }
.theme-dark .ref-scope-tab.is-on.is-cn { background: #1e2f52; border-color: #3d5aa8; }
.theme-dark .ref-scope-tab.is-on.is-cn .ref-scope-name { color: #9dbcff; }
.theme-dark .ref-scope-tab.is-on.is-sh { background: #3d2617; border-color: #9a5b1a; }
.theme-dark .ref-scope-tab.is-on.is-sh .ref-scope-name { color: #f0a878; }
.theme-dark .ref-scope-tab.is-on.is-sd { background: #14342a; border-color: #28614a; }
.theme-dark .ref-scope-tab.is-on.is-sd .ref-scope-name { color: #6fd2a6; }
.ref-kind { color: var(--yb-text-3); font-size: 20rpx; }
.ref-part { max-width: 45%; overflow: hidden; padding: 4rpx 10rpx; border-radius: 8rpx; background: var(--yb-bg); color: var(--yb-text-3); font-size: 20rpx; white-space: nowrap; text-overflow: ellipsis; }
.ref-name { margin-top: 10rpx; color: var(--yb-text); font-size: 29rpx; font-weight: 700; line-height: 1.4; }
.ref-card-meta { display: flex; flex-wrap: wrap; gap: 8rpx 16rpx; margin-top: 8rpx; color: var(--yb-text-3); font-size: 21rpx; }
.ref-alias { display: -webkit-box; overflow: hidden; margin-top: 8rpx; color: var(--yb-text-3); font-size: 22rpx; line-height: 1.5; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.ref-detail { padding: 0 22rpx 20rpx; border-top: 1rpx solid var(--yb-border); }
.ref-fields { margin-top: 16rpx; }
.ref-field { display: flex; gap: 16rpx; padding: 10rpx 0; border-bottom: 1rpx solid var(--yb-border); }
.ref-field:last-child { border-bottom: 0; }
.ref-field-key { width: 150rpx; flex: none; color: var(--yb-text-3); font-size: 22rpx; }
.ref-field-value { min-width: 0; flex: 1; color: var(--yb-text); font-size: 24rpx; line-height: 1.5; word-break: break-all; }
.ref-block { margin-top: 16rpx; }
.ref-block-title { color: var(--yb-text-2); font-size: 23rpx; font-weight: 700; }
.ref-block-body { margin-top: 6rpx; color: var(--yb-text); font-size: 26rpx; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.ref-note { margin-top: 14rpx; color: var(--yb-text-3); font-size: 21rpx; line-height: 1.6; word-break: break-all; }
.ref-more { margin: 4rpx 0 20rpx; padding: 22rpx 0; border: 1rpx solid var(--yb-border); border-radius: 18rpx; background: var(--yb-surface); color: var(--yb-primary); font-size: 24rpx; text-align: center; }
.lang-bo .ref-title { line-height: 1.5; letter-spacing: 0; }
.lang-bo .ref-sub, .lang-bo .ref-note, .lang-bo .ref-block-body { line-height: 1.9; }
.lang-en .ref-scope-name { font-size: 23rpx; }
.ref-search { box-sizing: border-box; min-height: 44px; }
.ref-search-input { min-height: 44px; }
.ref-more { display: flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 44px; }
.ref-field-value, .ref-note { word-break: normal; overflow-wrap: anywhere; }

@media (min-width: 1024px) {
  .ref-page > .ref-side-rail { grid-column: 2; grid-row: 4; min-width: 0; padding: 20px; border: 1px solid var(--yb-border); border-radius: 24px; background: var(--yb-surface); box-shadow: 0 8px 28px rgba(26, 45, 90, 0.07); }
  .ref-page > .ref-count { grid-column: 1; grid-row: 4; align-self: start; margin-top: 8px; }
  .ref-page > .ref-card { grid-column: 1; }
  .ref-side-rail .ref-scopes { margin-bottom: 16px; }
  .ref-side-rail .ref-search { margin-bottom: 16px; }
}
</style>
