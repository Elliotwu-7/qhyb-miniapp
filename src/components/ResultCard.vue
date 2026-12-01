<script setup lang="ts">
import { computed } from 'vue'
import { useContentTranslation } from '../lib/content'
import { fitClass } from '../lib/fit'
import { matchedAliasHint, splitHighlight } from '../lib/highlight'
import HopList from './HopList.vue'
import PriceFigure from './PriceFigure.vue'
import YbIcon from './YbIcon.vue'
import { laterDateText, isEffectivelyStopped, isUpcoming, isUpcomingExecute, currentPriceOf, nextPriceOf, priceByLevel } from '../lib/status'
import { levelLabel } from '../lib/price'
import { categoryLabel, drugKindText, hcKindText, payLabel, pharmacopoeiaText, t } from '../lib/i18n'
import { isConsumable, isDrug, isLimitedDrug, isSpec, type HospitalLevel, type SearchItem } from '../lib/types'
import type { PharmacopoeiaHit } from '../lib/api'

const { ct, ctSoft } = useContentTranslation()

const props = defineProps<{
  item: SearchItem
  level: HospitalLevel
  query?: string
  hops?: Array<{ item: SearchItem; rel: string }>
  pharmacopoeia?: PharmacopoeiaHit[]
}>()

// 固定空数组，避免每次渲染传新引用触发小程序整列重发。
const NO_HOPS: Array<{ item: SearchItem; rel: string }> = []

const emit = defineEmits<{
  open: []
  jump: [id: string]
  warm: []
}>()

const specCard = computed(() => isSpec(props.item))
const drug = computed(() => isDrug(props.item))
const consumable = computed(() => isConsumable(props.item))
const stopped = computed(() => isEffectivelyStopped(props.item))
const upcoming = computed(() => isUpcoming(props.item))
const pending = computed(() => isUpcomingExecute(props.item))
const cardClass = computed(() => {
  const bits = ['result-card', 'is-compact']
  if (specCard.value) return [...bits, 'is-spec'].join(' ')
  if (drug.value) return [...bits, 'is-drug'].join(' ')
  if (consumable.value) bits.push('is-consumable')
  if (stopped.value) bits.push('is-stopped')
  if (props.item.merged && !pending.value) bits.push('is-merged')
  if (pending.value) bits.push('is-pending')
  if (upcoming.value) bits.push('is-soon')
  return bits.join(' ')
})
const liveLabel = computed(() => t('result.beforeStopLevel', { level: levelLabel(props.level) }))
const hcPriceText = computed(() => t(`hc.price.${props.item.hcPriceLabel}`))
const hcIsRange = computed(() => (props.item.hcPrice || '').includes('~'))
const displayName = computed(() => ctSoft(props.item.name))
const nameFit = computed(() => fitClass(displayName.value))
const nameParts = computed(() => splitHighlight(displayName.value, props.query || ''))
const codeParts = computed(() => splitHighlight(props.item.code || t('result.noCode'), props.query || ''))
const aliasMatch = computed(() => matchedAliasHint(props.item, props.query || ''))
const aliasParts = computed(() => (aliasMatch.value ? splitHighlight(ctSoft(aliasMatch.value), props.query || '') : []))
const payTag = computed(() => {
  const raw = drug.value ? props.item.payClass : props.item.payType || props.item.payClass
  if (!raw) return null
  const cls = raw.includes('甲') ? 'is-a' : raw.includes('乙') ? 'is-b' : 'is-c'
  return { text: payLabel(raw), cls }
})

function openLabel() {
  uni.navigateTo({ url: `/pkg-docs/label/label?drug=${encodeURIComponent(props.item.id)}&name=${encodeURIComponent(props.item.name)}` })
}
</script>

<template>
  <view :class="cardClass" hover-class="is-press" :hover-stay-time="80" @touchstart="emit('warm')" @click="emit('open')">
    <template v-if="specCard">
      <view class="result-main is-tight">
        <view class="result-name" :class="nameFit">
          <text v-for="(seg, idx) in nameParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text>
          <text class="limit-badge spec-kind">{{ t('common.spec') }}</text>
        </view>
        <view class="result-meta is-tight">
          <text class="meta-code"><text v-for="(seg, idx) in codeParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text></text>
          <text v-if="item.page">{{ t('spec.pageLabel', { page: item.page }) }}</text>
        </view>
      </view>
    </template>

    <template v-else-if="drug">
      <view v-if="item.paid === false" class="status-strip stop">{{ item.kind === 'excluded' ? t('result.fundExcluded') : item.kind === 'selfpay' ? t('result.selfpay') : t('result.commercial') }}</view>
      <view v-if="item.special" class="status-strip pending">{{ t('result.special') }}</view>
      <view class="result-main is-tight">
        <view class="result-name" :class="nameFit">
          <text v-for="(seg, idx) in nameParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text>
          <text v-if="isLimitedDrug(item)" class="limit-badge">{{ t('common.limitedShort') }}</text>
        </view>
        <view class="result-meta is-tight">
          <text v-if="payTag" class="pay-pill" :class="payTag.cls">{{ payTag.text }}</text>
          <text>{{ item.kind ? drugKindText(item.kind) : t('common.drug') }}</text>
          <text v-if="item.brand">商品名：{{ item.brand }}</text>
          <text v-if="item.forms?.length">{{ item.forms.map(ct).join(' / ') }}</text>
          <text v-if="item.protocol">{{ ct(item.protocol) }}</text>
        </view>
        <view v-if="aliasParts.length" class="alias-hint">
          <text class="alias-tag">别名命中</text>
          <text v-for="(seg, idx) in aliasParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text>
        </view>
        <view v-if="item.remark" class="result-note">{{ ct(item.remark) }}</view>
        <view v-for="(hit, i) in pharmacopoeia" :key="i" class="result-note">{{ t('drug.pharmacopoeia') }}：{{ pharmacopoeiaText(hit) }}</view>
      </view>
      <HopList :hops="hops || NO_HOPS" as-drug @jump="emit('jump', $event)" />
      <view class="result-cta cta-row" @click.stop="openLabel">
        <text>{{ t('nav.label') }}</text>
        <YbIcon name="chevron-right" :size="26" />
      </view>
    </template>

    <template v-else-if="consumable">
      <view v-if="stopped" class="status-strip stop">{{ t('hc.status.stopped') }}</view>
      <view v-else-if="pending" class="status-strip pending">{{ t('hc.status.pending') }}</view>
      <view class="result-main is-tight">
        <view class="result-name" :class="[nameFit, { 'is-stopped': stopped }]">
          <text v-for="(seg, idx) in nameParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text>
          <text class="limit-badge hc-kind">{{ hcKindText(item.hcKind) }}</text>
        </view>
        <view class="result-meta is-tight">
          <text class="meta-code"><text v-for="(seg, idx) in codeParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text></text>
          <text v-if="item.cat2 || item.cat1">{{ ct(item.cat2) || categoryLabel(item.cat1) }}</text>
          <text v-if="item.hcSpecCount">{{ t('hc.card.specCount', { count: item.hcSpecCount }) }}</text>
          <text v-if="item.unit">{{ ct(item.unit) }}</text>
        </view>
        <view v-if="item.hcPrice" class="hc-price">
          <text class="hc-price-label">{{ hcPriceText }}</text>
          <text class="hc-price-value">{{ item.hcPrice }}</text>
        </view>
        <view v-if="item.hcPrice && hcIsRange" class="result-note">{{ t('hc.price.range') }}</view>
        <view v-else-if="!item.hcPrice && item.hcKind === 'product'" class="result-note">{{ t('hc.card.noPrice') }}</view>
        <view v-if="item.remark" class="result-note">{{ t('result.remark', { text: ct(item.remark) }) }}</view>
      </view>
      <HopList :hops="hops || NO_HOPS" head-key="hop.relatedConsumables" note-key="hop.noteConsumable" @jump="emit('jump', $event)" />
    </template>

    <template v-else>
      <view v-if="stopped" class="status-strip stop">{{ t('result.stopped') }}</view>
      <view v-else-if="pending" class="status-strip pending">{{ t('result.executesAt', { date: ct(item.executeAt) }) }}</view>
      <view v-else-if="item.merged" class="status-strip merge">{{ t('result.merged') }}</view>
      <view v-else-if="upcoming" class="status-strip soon">{{ t('result.stopsAt', { date: laterDateText(item.stopAt) }) }}</view>
      <view class="result-main is-tight">
        <view class="card-top-row">
          <view class="card-title-col">
            <view class="result-name" :class="[nameFit, { 'is-stopped': stopped }]">
              <text v-for="(seg, idx) in nameParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text>
            </view>
            <view class="result-meta is-tight">
              <text v-if="payTag" class="pay-pill" :class="payTag.cls">{{ payTag.text }}</text>
              <text>{{ item.cat1 ? categoryLabel(item.cat1) : t('result.uncategorized') }}</text>
              <text v-if="item.unit">{{ ct(item.unit) }}</text>
              <text class="meta-code"><text v-for="(seg, idx) in codeParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text></text>
            </view>
          </view>
        </view>
        <view v-if="aliasParts.length" class="alias-hint">
          <text class="alias-tag">{{ item.merged ? '含原项' : '别名' }}</text>
          <text v-for="(seg, idx) in aliasParts" :key="idx" :class="{ hl: seg.hit }">{{ seg.text }}</text>
        </view>
        <view class="card-price-row">
          <view v-if="stopped">
            <PriceFigure :value="priceByLevel(item, level)" :level="level" mode="dead" :label="liveLabel" />
          </view>
          <view v-else-if="pending">
            <view class="price-blocked">{{ t('result.notChargeable') }}</view>
            <PriceFigure :value="nextPriceOf(item, level)" :level="level" mode="future" :label="t('result.fromDate', { date: ct(item.executeAt) })" />
          </view>
          <PriceFigure v-else :value="currentPriceOf(item, level)" :level="level" mode="live" :label="t('result.livePrice')" />
          <text v-if="item.executeAt && !stopped && !pending" class="exec-badge">{{ ct(item.executeAt) }}</text>
        </view>
        <view v-if="stopped && item.stopAt" class="result-note">{{ ct(item.stopAt) }}</view>
        <view v-if="item.remark" class="result-note">{{ t('result.remark', { text: ct(item.remark) }) }}</view>
      </view>
      <HopList :hops="hops || NO_HOPS" @jump="emit('jump', $event)" />
      <view v-if="stopped && item.successors.length">
        <view v-for="s in item.successors" :key="s.id" class="result-cta cta-row" hover-class="is-press" :hover-stay-time="80" @click.stop="emit('jump', s.id)">
          <text class="cta-text">{{ t('result.useInstead', { name: ctSoft(s.name) }) }}</text>
          <YbIcon name="chevron-right" :size="26" />
        </view>
      </view>
    </template>
  </view>
</template>

<style lang="scss" scoped>
.result-main.is-tight {
  padding: 22rpx 26rpx 20rpx;
}
.result-meta.is-tight {
  align-items: center;
  gap: 8rpx 14rpx;
  margin-top: 12rpx;
}
.meta-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 22rpx;
  opacity: 0.85;
}
.card-price-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 4rpx;
}
.card-price-row :deep(.price-live),
.card-price-row :deep(.price-dead),
.card-price-row :deep(.price-future) {
  margin-top: 14rpx;
}
.card-price-row :deep(.price-live .num) {
  font-size: 46rpx;
}
.card-price-row :deep(.price-dead .num) {
  font-size: 38rpx;
}
.exec-badge {
  flex: none;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-size: 20rpx;
  font-weight: 600;
}
.alias-hint {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 10rpx;
  padding: 6rpx 14rpx;
  border-radius: 12rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-text-2);
  font-size: 22rpx;
  line-height: 1.45;
}
.alias-tag {
  flex: none;
  color: var(--yb-primary);
  font-weight: 700;
}
.limit-badge {
  display: inline-flex;
  align-items: center;
  min-height: 34rpx;
  margin-left: 10rpx;
  padding: 0 10rpx;
  border-radius: 8rpx;
  background: var(--yb-badge-limit-bg);
  color: var(--yb-badge-limit-fg);
  font-size: 20rpx;
  font-weight: 800;
  line-height: 34rpx;
  vertical-align: middle;
}
.limit-badge.hc-kind {
  background: var(--yb-badge-hc-bg);
  color: var(--yb-badge-hc-fg);
  font-weight: 600;
}
.limit-badge.spec-kind {
  background: var(--yb-badge-spec-bg);
  color: var(--yb-badge-spec-fg);
  font-weight: 600;
}
.hc-price {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
  margin-top: 10rpx;
}
.hc-price-label {
  color: var(--yb-text-3);
  font-size: 22rpx;
}
.hc-price-value {
  color: var(--yb-text);
  font-size: 34rpx;
  font-weight: 700;
}
.cta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}
.cta-text {
  flex: 1;
  min-width: 0;
}
</style>
