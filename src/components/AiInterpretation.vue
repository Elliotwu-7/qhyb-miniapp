<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { mpAiInterpretation, type AiInterpretation } from '../lib/api'
import { t } from '../lib/i18n'
import { isPending, visibleBlocks } from '../lib/interpretation'

const props = defineProps<{ entityId: string; version: string; lang: string }>()

const loading = ref(false)
const failed = ref(false)
const doc = ref<AiInterpretation | null>(null)

const shown = computed(() => visibleBlocks(doc.value))
const hasContent = computed(() => !loading.value && !failed.value && !!doc.value && !isPending(doc.value.state) && shown.value.blocks.length > 0)

// 取解读的序号。从 A 切到 B 时，A 的慢响应回来不能写 B 的解读。
// 版本和语言也算进这次取数：变了就重取，旧的回来同样不算。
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
  // 响应自己说的条目也要对上：慢回来的 A 不能写成 B 的内容。
  if (seq !== loadSeq) return
  if (!res.interpretation || res.interpretation.entityId !== id) {
    failed.value = true
    loading.value = false
    return
  }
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
  void load(id)
}, { immediate: true })
onUnmounted(() => { loadSeq += 1 })
</script>

<template>
  <view v-if="hasContent" class="ai-card">
    <view class="ai-head">
      <text class="ai-title">{{ t('ai.title') }}</text>
    </view>
    <view v-if="doc">
      <view class="muted">{{ t('ai.reviewNote', { status: t('rel.review.' + doc.reviewStatus) }) }}</view>
      <view v-for="block in shown.blocks" :key="block.title" class="ai-block">
        <view v-for="(statement, index) in block.statements" :key="index" class="ai-line">
          <text>{{ statement.text }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 和详情页的使用说明块同一套尺寸：rpx，实色底，描边。之前用 px 且引用了
   样式表里没有的 --yb-chip，背景落到近乎透明的兜底色，整块看起来像没渲染。 */
.ai-card { margin-top: 16rpx; padding: 20rpx 22rpx; border: 1rpx solid var(--yb-border); border-radius: 16rpx; background: var(--yb-level-track); }
.ai-head { display: flex; justify-content: space-between; align-items: center; }
.ai-title { color: var(--yb-text-2); font-size: 26rpx; font-weight: 600; }
.ai-block { margin-top: 16rpx; }
.ai-line { margin-bottom: 10rpx; color: var(--yb-text-2); font-size: 25rpx; line-height: 1.7; overflow-wrap: anywhere; }
.muted { color: var(--yb-text-3); margin-top: 10rpx; font-size: 24rpx; }
</style>
