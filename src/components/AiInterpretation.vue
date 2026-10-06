<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { mpAiAnswer, mpAiAsk, mpAiInterpretation, type AiEvidence, type AiInterpretation, type AiStatement } from '../lib/api'
import { t } from '../lib/i18n'
import { isPending, visibleBlocks } from '../lib/interpretation'
import { loadLocalSettings, token, withAuth } from '../lib/session'
import EvidenceSheet from './EvidenceSheet.vue'

const props = defineProps<{ entityId: string; version: string; lang: string }>()

const loading = ref(false)
const failed = ref(false)
const doc = ref<AiInterpretation | null>(null)
const open = ref(false)
const question = ref('')
const asking = ref(false)
const askNote = ref('')
// 回答引用的目录原文。和说明文字分开：说明是一句话，引用是可以逐条展开的原文。
const askCitations = ref<AiEvidence[]>([])
// 当前打开的那条解读依据。解读的证据不在关系接口上，抽屉改走下面的 loadEvidence。
const citeId = ref('')

const shown = computed(() => visibleBlocks(doc.value))
const stateKey = computed(() => {
  const state = doc.value?.state || ''
  if (state === 'queued') return 'ai.queued'
  if (state === 'running') return 'ai.running'
  if (state === 'failed') return 'ai.failed'
  if (state === 'insufficient_evidence') return 'ai.insufficient'
  return 'ai.empty'
})

// 取解读的序号。从 A 切到 B 时，A 的慢响应回来不能写 B 的解读。
// 版本和语言也算进这次取数：变了就重取，旧的回来同样不算。
let loadSeq = 0
// 提问的序号，和取解读分开算：提问途中换了条目、版本、语言或登录身份，
// 回来的登记结果和轮询结果都不再写到新的这一页上。
// 声明必须放在下面那个 immediate 监听之前：它一注册就执行回调，
// 回调里要递增这个序号，放在后面会在初始化时引用到还没声明的变量。
let askSeq = 0

async function load(id: string) {
  loadSeq += 1
  const seq = loadSeq
  const askedVersion = props.version
  const lang = props.lang
  doc.value = null
  if (!id) return
  loading.value = true
  failed.value = false
  let res: Awaited<ReturnType<typeof mpAiInterpretation>> | null = null
  try {
    res = await mpAiInterpretation(id, askedVersion, lang)
  } catch {
    if (seq !== loadSeq) return
    failed.value = true
    loading.value = false
    return
  }
  // 响应自己说的条目也要对上：慢回来的 A 不能写成 B 的内容。
  if (seq !== loadSeq || !res.interpretation || res.interpretation.entityId !== id) return
  // 同一条目也可能答错版本或错语言。字段带了才核：没带的响应不在这里否决，
  // 带了却对不上就整份丢掉，并结束加载、给出失败提示，而不是一直转圈。
  const versionOff = Boolean(res.interpretation.catalogVersion) && res.interpretation.catalogVersion !== askedVersion
  const langOff = Boolean(res.interpretation.language) && res.interpretation.language !== lang
  if (versionOff || langOff) {
    if (seq !== loadSeq) return
    failed.value = true
    loading.value = false
    return
  }
  doc.value = res.interpretation
  loading.value = false
}

watch([() => props.entityId, () => props.version, () => props.lang], ([id]) => {
  open.value = false
  askNote.value = ''
  askCitations.value = []
  citeId.value = ''
  // 进行中的提问属于旧条目。不把序号往前推的话，它回来时序号仍对得上，
  // 回答和引用就会写到新条目这一页上。
  askSeq += 1
  void load(id)
}, { immediate: true })

async function ask(text: string) {
  askSeq += 1
  const seq = askSeq
  const body = text.trim()
  const entity = props.entityId
  const askedVersion = props.version
  const lang = props.lang
  if (!body) {
    askNote.value = t('ai.askEmpty')
    return
  }
  asking.value = true
  askNote.value = ''
  askCitations.value = []
  // 问答要带上当前登录身份。没有登录态就不匿名登记：问题原文会留在服务端，
  // 匿名提交等于谁都能取走。
  loadLocalSettings()
  const mine = token.value
  if (!mine) {
    if (seq !== askSeq) return
    askNote.value = t('error.loginFirst')
    asking.value = false
    return
  }
  let posted: Awaited<ReturnType<typeof mpAiAsk>> | null = null
  try {
    posted = await withAuth((tok) => mpAiAsk({ question: body, entityId: entity, version: askedVersion, language: lang }, tok))
  } catch {
    // 登记失败的提示也只属于提问时的那一页。切走了就什么都不写，
    // 否则「这次没问上」会出现在另一个条目下面。
    if (seq !== askSeq || props.entityId !== entity || props.version !== askedVersion || props.lang !== lang) return
    askNote.value = t('ai.askFail')
    asking.value = false
    return
  }
  // 等登记的这段时间里切了条目、版本、语言或登录身份，结果属于旧的那一页，整段丢掉。
  if (seq !== askSeq || token.value !== mine || props.entityId !== entity || props.version !== askedVersion || props.lang !== lang) return
  question.value = ''
  askCitations.value = []
  // 先按登记结果给一句说明，轮询回来后再换成真正的回答或拒绝原因。
  askNote.value = posted.answer.reused ? t('ai.askReused') : t('ai.askQueued')
  // 轮询带身份，并且只接受当初提问的那个条目的回答。
  let polled: Awaited<ReturnType<typeof mpAiAnswer>> | null = null
  try {
    polled = await withAuth((tok) => mpAiAnswer(posted.answer.id, tok))
  } catch {
    if (seq !== askSeq || props.entityId !== entity || props.version !== askedVersion || props.lang !== lang) return
    asking.value = false
    return
  }
  if (seq !== askSeq || token.value !== mine || props.entityId !== entity || props.version !== askedVersion || props.lang !== lang) return
  if (polled.answer.entityId && polled.answer.entityId !== entity) return
  if (polled.answer.answer) askNote.value = polled.answer.answer
  else if (polled.answer.reason) askNote.value = polled.answer.reason
  else askNote.value = askNote.value + ' ' + t('ai.noAnswer')
  // 只留下确实带原文的引用。编号对得上但没有原文的，不算可见的引用。
  askCitations.value = (polled.answer.citations || []).filter((row) => row.quote)
  asking.value = false
}

// 解读的证据编号形如 ev-<条目>-<产品或 item>-<字段>。条目编号本身可以带冒号和连字符
// （如 master:CAER1000:高铁血红蛋白还原(MHB-RT)试验），所以不能按连字符切开。
// 关系抽屉的证据接口只认识关系边，不认识这种编号，所以这里按编号自己还原原文。
function loadEvidence(id: string) {
  const head = id.startsWith('ev-') ? id.slice(3) : ''
  const mark = head.lastIndexOf('-item-')
  const field = mark >= 0 ? head.slice(mark + 6) : ''
  const entity = mark >= 0 ? head.slice(0, mark) : ''
  const blocks = doc.value ? doc.value.blocks || [] : []
  // 循环里的临时量都声明在函数顶上。留在 while 里的话，压缩后可能和参数 id、
  // 或上面的 head/mark/field 撞名，微信开发者工具降级 ES5 时提升成 var 会把它们顶掉。
  let text = ''
  let index = 0
  let statements: AiStatement[] = []
  let inner = 0
  let statement: AiStatement | undefined
  let evids: string[] = []
  while (index < blocks.length && !text) {
    statements = blocks[index].statements || []
    inner = 0
    while (inner < statements.length) {
      statement = statements[inner]
      evids = statement.evidenceIds || []
      if (evids.indexOf(id) >= 0) text = statement.text
      inner += 1
    }
    index += 1
  }
  if (!text || entity !== props.entityId) return null
  // 出处只认服务端带回的证据行：解读文档里的 evidences，或问答回答里的引用。
  // 对不上就不给。句子本身不是原文，不能带着「已核对」的状态和空哈希送进抽屉。
  const cited = (doc.value && doc.value.evidences ? doc.value.evidences : []).filter((item) => item.id === id)[0]
  const row = cited || askCitations.value.filter((item) => item.id === id)[0]
  if (!row || !row.quote || !row.sourceHash) return null
  return {
    id,
    relationId: '',
    fromId: entity,
    toId: '',
    quote: row.quote,
    quoteAvailable: true,
    nature: '',
    basis: row.label ? row.label : field,
    region: row.region,
    scope: row.catalogVersion,
    reviewStatus: doc.value ? doc.value.reviewStatus : '',
    sourceVersion: row.catalogVersion,
    sourceHash: row.sourceHash,
  }
}
</script>

<template>
  <view class="ai-card">
    <view class="ai-head">
      <text class="ai-title">{{ t('ai.title') }}</text>
      <view v-if="doc && !isPending(doc.state) && shown.blocks.length" class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="open = !open">{{ t('ai.open') }}</view>
    </view>
    <view v-if="loading" class="muted">{{ t('ai.loading') }}</view>
    <view v-else-if="failed" class="muted">{{ t('ai.failedLoad') }}</view>
    <view v-else-if="!doc || isPending(doc.state) || !shown.blocks.length" class="muted">{{ t(stateKey) }}</view>
    <view v-else>
      <view class="muted">{{ t('ai.reviewNote', { status: t('rel.review.' + doc.reviewStatus) }) }}</view>
      <view v-if="shown.hidden" class="ai-warn">{{ t('ai.noEvidence') }}</view>
      <view v-if="open">
        <view v-for="block in shown.blocks" :key="block.title" class="ai-block">
          <text class="ai-block-title">{{ block.title }}</text>
          <view v-for="(statement, index) in block.statements" :key="index" class="ai-line">
            <text>{{ statement.text }}</text>
            <view v-for="evid in statement.evidenceIds" :key="evid" class="ai-cite" hover-class="is-press" :hover-stay-time="80" @click="citeId = evid">{{ t('ai.evidence') }}</view>
          </view>
        </view>
        <view v-for="(gap, index) in doc.missing" :key="'m' + index" class="muted">{{ t('ai.missing', { text: gap }) }}</view>
      </view>
    </view>
    <view v-if="doc && doc.state === 'insufficient_evidence'">
      <view v-for="(gap, index) in doc.missing" :key="'g' + index" class="muted">{{ t('ai.missing', { text: gap }) }}</view>
    </view>
    <view class="ai-ask">
      <text class="ai-title">{{ t('ai.ask') }}</text>
      <view class="ai-quick">
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="ask(t('ai.quick.what'))">{{ t('ai.quick.what') }}</view>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="ask(t('ai.quick.why'))">{{ t('ai.quick.why') }}</view>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="ask(t('ai.quick.missing'))">{{ t('ai.quick.missing') }}</view>
      </view>
      <input class="ai-input" :placeholder="t('ai.askPlaceholder')" :value="question" @input="question = ($event as { detail: { value: string } }).detail.value" />
      <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="ask(question)">{{ asking ? t('ai.polling') : t('ai.askSend') }}</view>
      <view v-if="askNote" class="muted">{{ askNote }}</view>
      <view v-for="row in askCitations" :key="row.id" class="ai-quote">{{ row.quote }}</view>
    </view>
  </view>
  <EvidenceSheet :evidence-id="citeId" :version="props.version" :load-evidence="loadEvidence" @close="citeId = ''" />
</template>

<style lang="scss" scoped>
.ai-card { margin-top: 24px; padding: 16px; border-radius: 12px; background: var(--yb-chip, rgba(0, 0, 0, 0.03)); }
.ai-head { display: flex; justify-content: space-between; align-items: center; }
.ai-title { font-weight: 600; }
.ai-warn { color: var(--yb-rel-audit, #7c3aed); margin-top: 8px; }
.ai-block { margin-top: 12px; }
.ai-block-title { display: block; font-weight: 600; margin-bottom: 4px; }
.ai-line { margin-bottom: 4px; }
.ai-cite { min-height: 44px; padding: 0 12px; display: inline-flex; align-items: center; border-radius: 8px; background: var(--yb-bg, #fff); font-size: 13px; color: var(--yb-rel-mention, #2563eb); }
.ai-quote { margin-top: 8px; padding: 8px 12px; border-left: 3px solid var(--yb-rel-mention, #2563eb); }
.ai-ask { margin-top: 16px; }
.ai-quick { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.ai-input { width: 100%; min-height: 44px; margin-bottom: 8px; padding: 0 12px; border-radius: 8px; background: var(--yb-bg, #fff); }
.muted { color: var(--yb-muted, #6b7280); margin-top: 8px; }
.rel-hit { min-height: 44px; padding: 0 12px; display: inline-flex; align-items: center; border-radius: 8px; background: var(--yb-bg, #fff); font-size: 13px; }
</style>
