<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { onLoad, onShow, onReachBottom, onShareAppMessage, onUnload } from '@dcloudio/uni-app'
import HomePill from '../../components/HomePill.vue'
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
    <view class="pharma-title">{{ doc ? doc.name : '中国药典 · 2025' }}</view>
    <view class="pharma-note">原文为中文扫描识别稿，数值、表格和公式需对照原书核对。第三部现有源文件存在跳页和透印。</view>
    <view v-if="!documentId" class="pharma-browser">
      <view class="pharma-search">
        <input v-model="q" :maxlength="120" placeholder="药名、饮片、通则编号、试剂或正文关键词" confirm-type="search" @confirm="load()" />
        <button class="yb-btn" @click="load()">查询</button>
      </view>
      <view class="pharma-volumes"><button v-for="v in volumes" :key="v.id" class="yb-btn is-ghost" :class="{ selected: volume === v.id }" @click="chooseVolume(v.id)">{{ v.name }}</button></view>
      <picker :range="availableParts" :value="partIndex" @change="choosePart"><view class="pharma-card">内容分类：{{ part || '全部内容' }}　⌄</view></picker>
      <view class="pharma-note">{{ total }} 个搜索入口（含正文、饮片子条目、试剂和索引，不等同于药典品种数）</view>
      <view v-for="entry in entries" :key="entry.id" class="pharma-card" hover-class="is-press" @click="openDocument(entry.id)">
        <view class="pharma-name">{{ entry.name }}　›</view>
        <view class="pharma-note">{{ entry.volume }} · {{ entry.part }} · 印刷页 {{ entry.bookPage ?? '未标注' }} · PDF {{ entry.pdfPage }}</view>
        <view class="pharma-preview">{{ entry.preview }}</view>
      </view>
      <view v-if="!busy && !error && !total" class="pharma-note">未找到匹配条目。可以换用药典品名、通则编号或更短的关键词。</view>
      <button v-if="entries.length < total" class="yb-btn is-ghost" :disabled="busy" @click="load(false)">加载更多（{{ entries.length }} / {{ total }}）</button>
    </view>
    <view v-if="doc" class="pharma-document">
      <view class="pharma-note">{{ doc.volume }} · {{ doc.part }} · 印刷页 {{ doc.bookPage ?? '未标注' }} · PDF {{ doc.pdfPage }}</view>
      <view v-if="doc.pinyin || doc.english || doc.latin" class="pharma-note">{{ doc.pinyin }} {{ doc.english }} {{ doc.latin }}</view>
      <view v-if="doc.parent" class="pharma-card" @click="openDocument(doc.parent.id)">来源条目：{{ doc.parent.name }}　›</view>
      <view v-if="doc.kind !== 'primary' && doc.parentId" class="pharma-note">本页展示该子条目的原文范围；共用项目请查看来源条目。</view>
      <view v-for="(block, index) in visibleText" :key="index" class="pharma-text" selectable>{{ block }}</view>
      <button v-if="sectionShown < textBlocks.length" class="yb-btn is-ghost" @click="sectionShown += 12">继续阅读正文</button>
      <view v-if="doc.children.length" class="pharma-name">相关子条目（{{ doc.children.length }}）</view>
      <view v-for="child in visibleChildren" :key="child.id" class="pharma-card" @click="openDocument(child.id)">{{ child.name }} · {{ child.part }}　›</view>
      <button v-if="childShown < doc.children.length" class="yb-btn is-ghost" @click="childShown += 30">更多子条目</button>
      <view v-if="references.length" class="pharma-name">引用通则</view>
      <view v-for="r in visibleReferences" :key="r.code + ':' + r.targetId" class="pharma-card" @click="r.targetId && openDocument(r.targetId)">{{ r.code }} {{ r.name || '原文引用，目标待核对' }} {{ r.targetId ? '›' : '' }}</view>
      <button v-if="referenceShown < references.length" class="yb-btn is-ghost" @click="referenceShown += 30">更多引用</button>
      <view class="pharma-name">来源页 OCR</view>
      <view class="pharma-note">保留原扫描页的识别文字，以下不是 PDF 原图。</view>
      <view class="pharma-volumes"><button v-for="p in doc.pages" :key="p" class="yb-btn is-ghost" :class="{ selected: sourcePage === p }" @click="readPage(p)">PDF {{ p }}</button></view>
      <view v-if="pageBusy" class="pharma-note">正在读取来源页…</view>
      <view v-if="pageError" class="pharma-error">{{ pageError }}<button class="yb-btn is-ghost" @click="readPage(sourcePage)">重试</button></view>
      <view v-if="rawPage" class="pharma-note">PDF {{ rawPage.pdf_page }} · 印刷页 {{ rawPage.book_page ?? '未标注' }}</view>
      <view v-for="(block, index) in rawBlocks" :key="index" class="pharma-text" selectable>{{ block }}</view>
    </view>
    <view v-if="busy" class="pharma-note">正在读取药典…</view>
    <view v-if="error" class="pharma-error">{{ error }}<button class="yb-btn is-ghost" @click="documentId ? readDocument() : load(entries.length === 0)">重试</button></view>
  </view>
</template>

<style scoped>
.pharma-page { padding-bottom: calc(24px + env(safe-area-inset-bottom)); }
.pharma-title { font-size: 25px; font-weight: 700; margin: 18px 0 10px; }
.pharma-note { font-size: 13px; line-height: 1.7; color: var(--yb-text-3); margin: 10px 0; }
.pharma-search { display: flex; align-items: center; gap: 8px; margin: 18px 0; }
.pharma-search input { box-sizing: border-box; flex: 1; min-width: 0; min-height: 44px; padding: 12px; border: 1px solid var(--yb-border); border-radius: 12px; background: var(--yb-surface); color: var(--yb-text); }
.pharma-volumes { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.pharma-volumes button { margin: 0; font-size: 13px; }
.pharma-volumes .selected { color: var(--yb-primary); border-color: var(--yb-primary); }
.pharma-card { padding: 14px; margin: 12px 0; border: 1px solid var(--yb-border); border-radius: 12px; background: var(--yb-surface); }
.pharma-name { font-size: 17px; font-weight: 600; margin: 12px 0; }
.pharma-preview { font-size: 14px; line-height: 1.7; }
.pharma-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.9; margin: 14px 0; }
.pharma-error { color: var(--yb-soon-fg); margin: 14px 0; }

@media (min-width: 1024px) {
  .pharma-page > .pharma-title,
  .pharma-page > .pharma-note,
  .pharma-page > .pharma-browser,
  .pharma-page > .pharma-document { grid-column: 1 / -1; }
  .pharma-browser { margin-top: 8px; }
}
</style>
