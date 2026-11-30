<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { onLoad, onShow, onReachBottom, onShareAppMessage, onUnload } from '@dcloudio/uni-app'
import HomePill from '../../components/HomePill.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import YbIcon from '../../components/YbIcon.vue'
import { mpPharmaDocument, mpPharmaPage, mpPharmaSearch, mpPharmaStats, type PharmaDocument, type PharmaEntry } from '../../lib/api'
import { failMessage } from '../../lib/fail'
import { routeValue } from '../../lib/route'
import { applyChrome, themeMode } from '../../lib/theme'
import { enableShare } from '../../lib/share'

const q = ref('')
const volume = ref('')
const part = ref('')
const volumes = [{ id: '', name: '全部四部' }, { id: 'yibu', name: '一部' }, { id: 'erbu', name: '二部' }, { id: 'sanbu', name: '三部' }, { id: 'sibu', name: '四部' }]
const parts = ref<{ volume: string; part: string; count: number }[]>([])
const availableParts = computed(() => ['全部内容', ...Array.from(new Set(parts.value.filter(p => !volume.value || p.volume === volume.value).map(p => p.part)))])
const partIndex = computed(() => Math.max(0, availableParts.value.indexOf(part.value)))
const entries = shallowRef<PharmaEntry[]>([])
const total = ref(0)
const busy = ref(false)
const error = ref('')
const doc = shallowRef<PharmaDocument | null>(null)
const documentId = ref(0)
const sectionShown = ref(12)
const childShown = ref(30)
const referenceShown = ref(30)
const rawPage = shallowRef<{ text: string; pdf_page: number; book_page: number | null; status: string } | null>(null)
const pageBusy = ref(false)
const pageError = ref('')
const sourcePage = ref(0)
let generation = 0
let pageGeneration = 0

// Split large index/reference texts before passing them to the view layer.
const textBlocks = computed(() => (doc.value?.text || '').match(/[\s\S]{1,5000}/g) || [])
const visibleText = computed(() => textBlocks.value.slice(0, sectionShown.value))
const rawBlocks = computed(() => (rawPage.value?.text || '').match(/[\s\S]{1,5000}/g) || [])
const references = computed(() => {
  const seen = new Set<string>()
  return (doc.value?.references || []).filter(r => {
    const key = `${r.code}:${r.targetId}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
})
const visibleChildren = computed(() => (doc.value?.children || []).slice(0, childShown.value))
const visibleReferences = computed(() => references.value.slice(0, referenceShown.value))

function openDocument(id: number) {
  uni.navigateTo({ url: `/pkg-docs/pharmacopoeia/pharmacopoeia?id=${id}`, fail: () => uni.redirectTo({ url: `/pkg-docs/pharmacopoeia/pharmacopoeia?id=${id}` }) })
}
async function load(reset = true) {
  let result: Awaited<ReturnType<typeof mpPharmaSearch>>
  const ticket = reset ? ++generation : generation
  const offset = reset ? 0 : entries.value.length
  if (!reset && (busy.value || offset >= total.value)) return
  busy.value = true
  error.value = ''
  if (reset) { entries.value = []; total.value = 0 }
  try {
    result = await mpPharmaSearch(q.value.trim(), volume.value, part.value, offset)
    if (ticket !== generation) return
    if (!result.ok) throw new Error('药典库暂时不可用，请重试')
    entries.value = reset ? result.results : [...entries.value, ...result.results]
    total.value = result.total
  } catch (err) {
    if (ticket === generation) error.value = failMessage(err, '读取药典失败，请重试')
  } finally {
    if (ticket === generation) busy.value = false
  }
}
async function readDocument() {
  let result: Awaited<ReturnType<typeof mpPharmaDocument>>
  const ticket = ++generation
  const id = documentId.value
  busy.value = true
  error.value = ''
  try {
    result = await mpPharmaDocument(id)
    if (ticket !== generation) return
    if (!result.ok || !result.document || result.document.id !== id) throw new Error('药典正文暂时不可用')
    doc.value = result.document
  } catch (err) { if (ticket === generation) error.value = failMessage(err, '读取正文失败，请重试') }
  finally { if (ticket === generation) busy.value = false }
}
async function readPage(number: number) {
  let result: Awaited<ReturnType<typeof mpPharmaPage>>
  const ticket = ++pageGeneration
  if (!doc.value) return
  sourcePage.value = number
  pageBusy.value = true
  pageError.value = ''
  rawPage.value = null
  try {
    result = await mpPharmaPage(doc.value.volumeId, number)
    if (ticket !== pageGeneration) return
    if (!result.ok || !result.page || result.page.pdf_page !== number) throw new Error('来源页暂时不可用')
    rawPage.value = result.page
  } catch (err) { if (ticket === pageGeneration) pageError.value = failMessage(err, '读取来源页失败，请重试') }
  finally { if (ticket === pageGeneration) pageBusy.value = false }
}
function chooseVolume(id: string) { volume.value = id; part.value = ''; void load() }
function choosePart(event: { detail: { value: string | number } }) {
  part.value = availableParts.value[Number(event.detail.value)] || ''
  if (part.value === '全部内容') part.value = ''
  void load()
}
onLoad(options => {
  applyChrome()
  enableShare()
  documentId.value = Number(routeValue(options?.id)) || 0
  q.value = routeValue(options?.q)
  if (documentId.value) void readDocument()
  else {
    void mpPharmaStats().then(r => { parts.value = r.parts || [] }).catch(() => undefined)
    void load()
  }
})
onReachBottom(() => { if (!documentId.value) void load(false) })
onShow(() => {
  applyChrome()
  uni.setNavigationBarTitle({ title: '中国药典 · 2025' })
})
onUnload(() => { generation += 1; pageGeneration += 1 })
onShareAppMessage(() => ({ title: doc.value?.name || '中国药典 · 2025 四部查询', path: `/pkg-docs/pharmacopoeia/pharmacopoeia?${documentId.value ? 'id=' + documentId.value : 'q=' + encodeURIComponent(q.value)}` }))
</script>

<template>
  <view class="yb-page pharma-page wide-data-page" :class="{ 'theme-dark': themeMode === 'dark' }">
    <HomePill />
    <view class="pharma-head yb-in">
      <view class="pharma-eyebrow">
        <YbIcon name="book" :size="24" />
        <text>中国药典 · 2025 年版</text>
      </view>
      <view class="pharma-title">{{ doc ? doc.name : '四部检索与阅读' }}</view>
      <view class="pharma-note">原文为中文扫描识别稿，数值、表格和公式需对照原书核对。第三部现有源文件存在跳页和透印。</view>
    </view>

    <view v-if="!documentId" class="pharma-browser">
      <view class="search-box pharma-search">
        <view class="search-icon"><YbIcon name="search" :size="32" /></view>
        <input v-model="q" class="search-input" :maxlength="120" placeholder="药名、饮片、通则编号或正文关键词" placeholder-class="search-placeholder" confirm-type="search" @confirm="load()" />
        <view class="search-clear" :class="{ 'is-hidden': !q }" hover-class="is-press" :hover-stay-time="80" @click="q = ''; load()">
          <YbIcon name="close" :size="22" />
        </view>
        <button class="pharma-submit" hover-class="is-press" @click="load()">查询</button>
      </view>

      <view class="pharma-volumes">
        <view
          v-for="v in volumes"
          :key="v.id"
          class="pharma-vol-pill"
          :class="{ 'is-on': volume === v.id }"
          hover-class="is-press"
          :hover-stay-time="80"
          @click="chooseVolume(v.id)"
        >{{ v.name }}</view>
      </view>

      <picker :range="availableParts" :value="partIndex" @change="choosePart">
        <view class="pharma-picker" hover-class="is-press">
          <text class="pharma-picker-label">内容分类</text>
          <view class="pharma-picker-val">
            <text>{{ part || '全部内容' }}</text>
            <YbIcon name="chevron-down" :size="24" />
          </view>
        </view>
      </picker>

      <view class="pharma-count">{{ total }} 个搜索入口（含正文、饮片子条目、试剂与索引）</view>

      <view v-for="entry in entries" :key="entry.id" class="pharma-card" hover-class="is-press" :hover-stay-time="80" @click="openDocument(entry.id)">
        <view class="pharma-card-top">
          <text class="pharma-name">{{ entry.name }}</text>
          <view class="pharma-arrow"><YbIcon name="chevron-right" :size="26" /></view>
        </view>
        <view class="pharma-meta">{{ entry.volume }} · {{ entry.part }} · 印刷页 {{ entry.bookPage ?? '未标注' }} · PDF {{ entry.pdfPage }}</view>
        <view v-if="entry.preview" class="pharma-preview">{{ entry.preview }}</view>
      </view>

      <view v-if="!busy && !error && !total" class="muted pad">未找到匹配条目。可以换用药典品名、通则编号或更短的关键词。</view>
      <button v-if="entries.length < total" class="yb-btn is-ghost pharma-more" :disabled="busy" @click="load(false)">加载更多（{{ entries.length }} / {{ total }}）</button>
    </view>

    <view v-if="doc" class="pharma-document">
      <view class="surface pharma-doc-meta">
        <view class="pharma-meta">{{ doc.volume }} · {{ doc.part }} · 印刷页 {{ doc.bookPage ?? '未标注' }} · PDF {{ doc.pdfPage }}</view>
        <view v-if="doc.pinyin || doc.english || doc.latin" class="pharma-latin">{{ doc.pinyin }} {{ doc.english }} {{ doc.latin }}</view>
      </view>

      <view v-if="doc.parent" class="pharma-card" hover-class="is-press" @click="openDocument(doc.parent.id)">
        <view class="pharma-card-top">
          <text class="pharma-name">来源条目：{{ doc.parent.name }}</text>
          <view class="pharma-arrow"><YbIcon name="chevron-right" :size="26" /></view>
        </view>
      </view>
      <view v-if="doc.kind !== 'primary' && doc.parentId" class="pharma-note">本页展示该子条目的原文范围；共用项目请查看来源条目。</view>

      <view class="surface pharma-reader">
        <view v-for="(block, index) in visibleText" :key="index" class="pharma-text" selectable>{{ block }}</view>
        <button v-if="sectionShown < textBlocks.length" class="yb-btn is-ghost pharma-more" @click="sectionShown += 12">继续阅读正文</button>
      </view>

      <view v-if="doc.children.length" class="pharma-subhead">相关子条目（{{ doc.children.length }}）</view>
      <view v-for="child in visibleChildren" :key="child.id" class="pharma-card" hover-class="is-press" @click="openDocument(child.id)">
        <view class="pharma-card-top">
          <text class="pharma-name">{{ child.name }} · {{ child.part }}</text>
          <view class="pharma-arrow"><YbIcon name="chevron-right" :size="26" /></view>
        </view>
      </view>
      <button v-if="childShown < doc.children.length" class="yb-btn is-ghost pharma-more" @click="childShown += 30">更多子条目</button>

      <view v-if="references.length" class="pharma-subhead">引用通则</view>
      <view v-for="r in visibleReferences" :key="r.code + ':' + r.targetId" class="pharma-card" hover-class="is-press" @click="r.targetId && openDocument(r.targetId)">
        <view class="pharma-card-top">
          <text class="pharma-name">{{ r.code }} {{ r.name || '原文引用，目标待核对' }}</text>
          <view v-if="r.targetId" class="pharma-arrow"><YbIcon name="chevron-right" :size="26" /></view>
        </view>
      </view>
      <button v-if="referenceShown < references.length" class="yb-btn is-ghost pharma-more" @click="referenceShown += 30">更多引用</button>

      <view class="surface">
        <view class="section-label">来源页 OCR</view>
        <view class="pharma-note">保留原扫描页的识别文字，以下不是 PDF 原图。</view>
        <view class="pharma-volumes">
          <view v-for="p in doc.pages" :key="p" class="pharma-vol-pill" :class="{ 'is-on': sourcePage === p }" hover-class="is-press" @click="readPage(p)">PDF {{ p }}</view>
        </view>
        <view v-if="pageBusy" class="pharma-note">正在读取来源页…</view>
        <view v-if="pageError" class="pharma-error">{{ pageError }}<button class="yb-btn is-ghost pharma-more" @click="readPage(sourcePage)">重试</button></view>
        <view v-if="rawPage" class="pharma-meta">PDF {{ rawPage.pdf_page }} · 印刷页 {{ rawPage.book_page ?? '未标注' }}</view>
        <view v-for="(block, index) in rawBlocks" :key="index" class="pharma-text" selectable>{{ block }}</view>
      </view>
    </view>

    <view v-if="busy" class="muted pad">正在读取药典…</view>
    <view v-if="error" class="surface pharma-error">{{ error }}<button class="yb-btn is-ghost pharma-more" @click="documentId ? readDocument() : load(entries.length === 0)">重试</button></view>
    <AdNativeCard placement="search" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.pharma-head { padding: 6rpx 4rpx 20rpx; }
.pharma-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-pay-a-bg);
  color: var(--yb-pay-a-fg);
  font-size: 21rpx;
  font-weight: 700;
}
.pharma-title { margin-top: 12rpx; color: var(--yb-text); font-size: 38rpx; font-weight: 750; line-height: 1.32; letter-spacing: -0.02em; }
.pharma-note { font-size: 23rpx; line-height: 1.65; color: var(--yb-text-3); margin-top: 10rpx; }
.pharma-search { margin: 8rpx 0 18rpx; }
.pharma-submit {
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
.pharma-submit::after { border: 0; }
.pharma-volumes { display: flex; flex-wrap: wrap; gap: 10rpx; margin: 14rpx 0; }
.pharma-vol-pill {
  padding: 10rpx 22rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 24rpx;
  font-weight: 600;
}
.pharma-vol-pill.is-on {
  background: var(--yb-primary-soft);
  border-color: var(--yb-chip-on-border);
  color: var(--yb-primary);
  font-weight: 700;
}
.pharma-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 24rpx;
  margin: 14rpx 0;
  border-radius: 24rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}
.pharma-picker-label { color: var(--yb-text-3); font-size: 24rpx; }
.pharma-picker-val { display: inline-flex; align-items: center; gap: 8rpx; color: var(--yb-text); font-size: 25rpx; font-weight: 650; }
.pharma-count { margin: 12rpx 4rpx 16rpx; color: var(--yb-text-3); font-size: 23rpx; }
.pharma-card {
  padding: 22rpx 24rpx;
  margin: 0 0 16rpx;
  border: 1rpx solid var(--yb-border);
  border-radius: 26rpx;
  background: var(--yb-glass);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: var(--yb-card-shadow);
}
.pharma-card-top { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.pharma-name { flex: 1; min-width: 0; color: var(--yb-text); font-size: 29rpx; font-weight: 650; line-height: 1.4; }
.pharma-arrow { flex: none; color: var(--yb-text-4); display: inline-flex; align-items: center; }
.pharma-meta { margin-top: 8rpx; color: var(--yb-text-3); font-size: 22rpx; line-height: 1.5; }
.pharma-latin { margin-top: 6rpx; color: var(--yb-text-2); font-size: 23rpx; line-height: 1.5; }
.pharma-preview {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  margin-top: 10rpx;
  color: var(--yb-text-2);
  font-size: 25rpx;
  line-height: 1.65;
}
.pharma-subhead { margin: 24rpx 4rpx 14rpx; color: var(--yb-text); font-size: 27rpx; font-weight: 700; }
.pharma-text { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--yb-text); font-size: 27rpx; line-height: 1.85; margin: 10rpx 0; }
.pharma-more { margin-top: 14rpx; }
.pharma-error { color: var(--yb-soon-fg); font-size: 25rpx; text-align: center; }

@media (min-width: 1024px) {
  .pharma-page > .pharma-head,
  .pharma-page > .pharma-browser,
  .pharma-page > .pharma-document { grid-column: 1 / -1; }
  .pharma-browser { margin-top: 8px; }
}
</style>
