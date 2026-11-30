<script setup lang="ts">
import { computed } from 'vue'
import { useContentTranslation } from '../lib/content'
const { ctSoft } = useContentTranslation()
import { edgeRelText, t } from '../lib/i18n'
import { isDrug, type SearchItem } from '../lib/types'
import YbIcon from './YbIcon.vue'

const props = defineProps<{
  hops: Array<{ item: SearchItem; rel: string }>
  asDrug?: boolean
  headKey?: string
  noteKey?: string
}>()

const emit = defineEmits<{
  jump: [id: string]
}>()

const headText = computed(() => t(props.headKey || (props.asDrug ? 'hop.relatedServices' : 'hop.relatedDrugs')))
const noteText = computed(() => t(props.noteKey || 'hop.note'))

const groups = computed(() => {
  const out: Array<{ rel: string; label: string; rows: SearchItem[] }> = []
  const index = new Map<string, number>()
  props.hops.forEach((hop) => {
    const at = index.get(hop.rel)
    if (at === undefined) {
      index.set(hop.rel, out.length)
      out.push({ rel: hop.rel, label: edgeRelText(hop.rel), rows: [hop.item] })
    } else {
      out[at].rows.push(hop.item)
    }
  })
  return out
})
</script>

<template>
  <view v-if="hops.length" class="hop-list">
    <view class="hop-head">
      <view class="hop-head-left">
        <YbIcon name="link" :size="24" />
        <text class="hop-title">{{ headText }}</text>
      </view>
      <text class="hop-count">{{ hops.length }}</text>
    </view>
    <view class="hop-note">{{ noteText }}</view>
    <view v-for="group in groups" :key="group.rel" class="hop-group">
      <view class="hop-rel">
        <text>{{ group.label }}</text>
        <text class="hop-rel-n">{{ group.rows.length }}</text>
      </view>
      <view class="hop-chips">
        <view
          v-for="row in group.rows"
          :key="row.id"
          class="hop-chip"
          role="button"
          :aria-label="ctSoft(row.name)"
          hover-class="is-press"
          :hover-stay-time="70"
          @click.stop="emit('jump', row.id)"
        >
          <text class="hop-chip-name">{{ ctSoft(row.name) }}</text>
          <text v-if="!isDrug(row) && row.code" class="hop-chip-code">{{ row.code }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.hop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.hop-head-left {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  color: var(--yb-primary);
}

.hop-title {
  color: var(--yb-text);
  font-size: 25rpx;
  font-weight: 700;
}

.hop-count {
  font-size: 21rpx;
  font-weight: 650;
  color: var(--yb-text-3);
  background: var(--yb-level-track);
  border-radius: 999rpx;
  padding: 2rpx 14rpx;
}

.hop-note {
  margin-top: 8rpx;
  color: var(--yb-text-4);
  font-size: 21rpx;
  line-height: 1.5;
}

.hop-group {
  margin-top: 14rpx;
}

.hop-rel {
  display: flex;
  align-items: center;
  gap: 8rpx;
  font-size: 21rpx;
  color: var(--yb-text-3);
  margin-bottom: 10rpx;
}

.hop-rel-n {
  opacity: 0.7;
}

.hop-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.hop-chip {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  max-width: 100%;
  padding: 10rpx 18rpx;
  border-radius: 18rpx;
  background: var(--yb-primary-soft);
  border: 1rpx solid var(--yb-chip-on-border);
  color: var(--yb-primary);
  font-size: 23rpx;
  font-weight: 600;
  line-height: 1.35;
}

.hop-chip-name {
  overflow-wrap: anywhere;
}

.hop-chip-code {
  color: var(--yb-text-3);
  font-size: 20rpx;
  font-weight: 400;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
</style>
