<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { mpAiInterpretation, type AiInterpretation } from '../lib/api'
import { t } from '../lib/i18n'
import { isPending, visibleBlocks } from '../lib/interpretation'
import YbIcon from './YbIcon.vue'

const props = defineProps<{ entityId: string; version: string; lang: string }>()

const loading = ref(false)
const failed = ref(false)
const doc = ref<AiInterpretation | null>(null)

const shown = computed(() => visibleBlocks(doc.value))
const hasContent = computed(() => !loading.value && !failed.value && !!doc.value && !isPending(doc.value.state) && shown.value.blocks.length > 0)

let loadSeq = 0

async function load(id: string) {
  loadSeq += 1
  const seq = loadSeq
  const askedVersion = props.version
  const lang = props.lang
  doc.value = null
  loading.value = false
  failed.value = false
  if (!id) return
  loading.value = true
  let res: Awaited<ReturnType<typeof mpAiInterpretation>> | null = null
  try {
    res = await mpAiInterpretation(id, askedVersion, lang)
  } catch {
    if (seq !== loadSeq) return
    failed.value = true
    loading.value = false
    return
  }
  if (seq !== loadSeq) return
  if (!res.interpretation || res.interpretation.entityId !== id) {
    failed.value = true
    loading.value = false
    return
  }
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
  void load(id)
}, { immediate: true })
onUnmounted(() => { loadSeq += 1 })
</script>

<template>
  <view v-if="hasContent" class="ai-card">
    <view class="ai-head">
      <view class="ai-head-left">
        <YbIcon name="sparkles" :size="26" />
        <text class="ai-title">{{ t('ai.title') }}</text>
      </view>
    </view>
    <view v-if="doc">
      <view class="ai-review">{{ t('ai.reviewNote', { status: t('rel.review.' + doc.reviewStatus) }) }}</view>
      <view v-for="block in shown.blocks" :key="block.title" class="ai-block">
        <view v-for="(statement, index) in block.statements" :key="index" class="ai-line">
          <text>{{ statement.text }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.ai-card {
  padding: 24rpx 26rpx;
  border: 1rpx solid var(--yb-chip-on-border);
  border-radius: 28rpx;
  background: var(--yb-glass);
  backdrop-filter: saturate(185%) blur(24px);
  -webkit-backdrop-filter: saturate(185%) blur(24px);
  box-shadow: var(--yb-card-shadow);
}
.ai-head { display: flex; justify-content: space-between; align-items: center; }
.ai-head-left { display: inline-flex; align-items: center; gap: 10rpx; color: var(--yb-indigo); }
.ai-title { color: var(--yb-text); font-size: 26rpx; font-weight: 700; }
.ai-review { color: var(--yb-text-4); margin-top: 8rpx; font-size: 21rpx; }
.ai-block { margin-top: 14rpx; }
.ai-line { margin-bottom: 10rpx; color: var(--yb-text-2); font-size: 25rpx; line-height: 1.72; overflow-wrap: anywhere; }
.ai-line:last-child { margin-bottom: 0; }
</style>
