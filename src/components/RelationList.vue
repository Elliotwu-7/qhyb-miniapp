<script setup lang="ts">
import { t } from '../lib/i18n'
import type { KnowledgeRelation } from '../lib/api'
import type { RelationGroup } from '../lib/knowledge'

defineProps<{
  groups: RelationGroup[]
  nameOf: (id: string) => string
  otherOf: (row: KnowledgeRelation) => string
}>()

const emit = defineEmits<{
  (event: 'select', id: string): void
  (event: 'explore', id: string): void
  (event: 'evidence', id: string): void
  (event: 'detail', id: string): void
}>()
</script>

<template>
  <view class="rel-list">
    <view v-for="(group, index) in groups" :key="group.type" class="rel-group" :style="{ animationDelay: Math.min(index, 16) * 20 + 'ms' }">
      <view class="rel-group-head">
        <text class="rel-group-title">{{ t('rel.type.' + group.type) }}</text>
        <text class="rel-group-count">{{ t('rel.group.count', { count: String(group.rows.length) }) }}</text>
      </view>
      <view v-if="group.type === 'same_class'" class="rel-note">{{ t('rel.sameClassNote') }}</view>
      <view v-for="row in group.rows" :key="row.id" class="rel-row">
        <view class="rel-row-main" hover-class="is-press" :hover-stay-time="80" @click="emit('select', otherOf(row))">
          <text class="rel-row-name">{{ nameOf(otherOf(row)) }}</text>
          <text class="rel-row-meta">{{ t('rel.basis.' + row.basis) }} · {{ t('rel.review.' + row.reviewStatus) }}</text>
        </view>
        <view class="rel-row-actions">
          <view v-if="row.evidenceIds.length" class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="emit('evidence', row.evidenceIds[0])">{{ t('rel.viewEvidence') }}</view>
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="emit('explore', otherOf(row))">{{ t('rel.explore') }}</view>
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="emit('detail', otherOf(row))">{{ t('rel.openDetail') }}</view>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.rel-group { margin-bottom: 16px; animation: rel-in var(--yb-duration-panel) var(--yb-ease) both; }
.rel-group-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.rel-group-title { font-weight: 600; }
.rel-group-count { color: var(--yb-text-3); font-size: 12px; }
.rel-note { color: var(--yb-text-3); font-size: 12px; margin-bottom: 8px; }
.rel-row { padding: 12px 0; border-top: 1px solid var(--yb-border); overflow-wrap: anywhere; }
.rel-row-main { display: flex; flex-direction: column; justify-content: center; min-height: 44px; }
.rel-row-name { display: block; font-size: 15px; }
.rel-row-meta { display: block; color: var(--yb-text-3); font-size: 12px; margin-top: 4px; }
.rel-row-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.rel-hit { box-sizing: border-box; max-width: 100%; min-width: 44px; min-height: 44px; padding: 8px 12px; display: flex; align-items: center; border-radius: 8px; background: var(--yb-clear-bg); font-size: 13px; }
@keyframes rel-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .rel-group { animation: none; } }
.theme-dark .rel-row { border-top-color: rgba(255, 255, 255, 0.1); }
</style>
