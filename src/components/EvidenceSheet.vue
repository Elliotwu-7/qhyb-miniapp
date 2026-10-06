<script setup lang="ts">
import { ref, watch } from 'vue'
import { mpKnowledgeEvidence, type KnowledgeEvidence } from '../lib/api'
import { t } from '../lib/i18n'

const props = defineProps<{
  evidenceId: string
  version: string
  loadEvidence?: (id: string) => KnowledgeEvidence | null
}>()
const emit = defineEmits<{ (event: 'close'): void }>()

const loading = ref(false)
const failed = ref(false)
const missing = ref(false)
const evidence = ref<KnowledgeEvidence | null>(null)

async function load(id: string) {
  if (!id) return
  loading.value = true
  failed.value = false
  missing.value = false
  evidence.value = null
  // 结果声明在 try 外面：块里的 const 降级成 ES5 时会提升成 var，见 README
  let res: Awaited<ReturnType<typeof mpKnowledgeEvidence>> | null = null
  if (props.loadEvidence) {
    // 调用方自己给得出依据时不再走关系接口。给不出就按缺失处理，不发一个注定 404 的请求。
    evidence.value = props.loadEvidence(id)
    missing.value = !evidence.value
    loading.value = false
    return
  }
  try {
    res = await mpKnowledgeEvidence(id, props.version)
  } catch (err) {
    // 状态码直接读，不在块里声明：catch 里的 const 降级成 var 会顶掉函数参数
    missing.value = (err as { statusCode?: number }).statusCode === 404
    failed.value = !missing.value
    loading.value = false
    return
  }
  evidence.value = res.evidence
  loading.value = false
}

watch(() => props.evidenceId, (id) => { void load(id) }, { immediate: true })
</script>

<template>
  <view v-if="evidenceId" class="ev-mask" @click="emit('close')">
    <view class="ev-sheet" @click.stop>
      <view class="ev-head">
        <text class="ev-title">{{ t('rel.evidence.title') }}</text>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="emit('close')">×</view>
      </view>
      <view v-if="loading" class="muted">{{ t('rel.evidence.loading') }}</view>
      <view v-else-if="failed" class="muted">{{ t('rel.evidence.failed') }}</view>
      <view v-else-if="missing || !evidence" class="muted">{{ t('rel.evidence.missing') }}</view>
      <view v-else>
        <view v-if="evidence.quoteAvailable && evidence.quote" class="ev-block">
          <text class="ev-label">{{ t('rel.evidence.quote') }}</text>
          <text class="ev-quote">{{ evidence.quote }}</text>
        </view>
        <view v-else class="muted">{{ t('rel.evidence.noQuote') }}</view>
        <view class="ev-block">
          <text class="ev-label">{{ t('rel.evidence.source') }}</text>
          <text>{{ evidence.ruleVersion || evidence.basis }}</text>
        </view>
        <view v-if="evidence.sourceHash" class="ev-block">
          <text class="ev-label">{{ t('rel.evidence.hash') }}</text>
          <text class="ev-mono">{{ evidence.sourceHash }}</text>
        </view>
        <view class="ev-block">
          <text class="ev-label">{{ t('rel.evidence.scope') }}</text>
          <text>{{ evidence.scope }}</text>
        </view>
        <view class="muted">{{ t('rel.review.' + evidence.reviewStatus) }}</view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.ev-mask { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); z-index: 30; display: flex; align-items: flex-end; }
.ev-sheet { width: 100%; max-height: 70vh; overflow: auto; background: var(--yb-bg, #fff); border-radius: 16px 16px 0 0; padding: 16px 16px 32px; animation: ev-up var(--yb-duration-panel) var(--yb-ease); }
.ev-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.ev-title { font-weight: 600; font-size: 16px; }
.ev-block { margin: 12px 0; }
.ev-label { display: block; color: var(--yb-muted, #6b7280); font-size: 12px; margin-bottom: 4px; }
.ev-quote { display: block; padding: 8px 12px; border-left: 3px solid var(--yb-rel-mention, #2563eb); }
.ev-mono { font-family: monospace; font-size: 12px; word-break: break-all; }
.muted { color: var(--yb-muted, #6b7280); }
.rel-hit { min-width: 44px; min-height: 44px; display: flex; align-items: center; justify-content: center; font-size: 20px; }
@keyframes ev-up { from { transform: translateY(24px); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .ev-sheet { animation: none; } }
</style>
