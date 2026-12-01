<script setup lang="ts">
import { computed, ref } from 'vue'
import { allPolicyDocs, type PolicyDoc } from '../lib/policy'
import YbIcon from './YbIcon.vue'

const props = defineProps<{
  open: boolean
  doc?: PolicyDoc | null
  docs?: PolicyDoc[]
}>()

const emit = defineEmits<{
  close: []
}>()

const activeDoc = ref<PolicyDoc | null>(null)

const currentDoc = computed(() => activeDoc.value || props.doc || null)
const listDocs = computed(() => (props.docs && props.docs.length ? props.docs : allPolicyDocs()))

function closeSheet() {
  activeDoc.value = null
  emit('close')
}

function selectDoc(doc: PolicyDoc) {
  activeDoc.value = doc
}

function backToList() {
  activeDoc.value = null
}

function copyText(text: string, label: string) {
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: `已复制${label}`, icon: 'success' }),
  })
}
</script>

<template>
  <view v-if="open" class="policy-layer" @touchmove.stop.prevent>
    <view class="policy-backdrop" @click="closeSheet" />
    <view class="policy-sheet" role="dialog" aria-modal="true" @touchmove.stop>
      <view class="policy-head">
        <view class="policy-head-left">
          <view v-if="activeDoc && !doc" class="policy-back" hover-class="is-press" @click="backToList">
            <YbIcon name="chevron-left" :size="24" />
          </view>
          <YbIcon name="file-text" :size="28" />
          <text class="policy-head-title">{{ currentDoc ? currentDoc.label : '政策文件依据清单' }}</text>
        </view>
        <view class="policy-close" hover-class="is-press" @click="closeSheet">
          <YbIcon name="close" :size="24" />
        </view>
      </view>

      <!-- 单份文件详情 -->
      <scroll-view v-if="currentDoc" scroll-y class="policy-body">
        <view class="policy-doc-hero">
          <text class="policy-doc-no">{{ currentDoc.docNo }}</text>
          <text class="policy-doc-title">{{ currentDoc.title }}</text>
        </view>

        <view class="policy-meta-card">
          <view class="policy-meta-row">
            <text class="policy-meta-k">标准简称</text>
            <text class="policy-meta-v">{{ currentDoc.label }}</text>
          </view>
          <view class="policy-meta-row">
            <text class="policy-meta-k">发文机关</text>
            <text class="policy-meta-v">{{ currentDoc.issuer }}</text>
          </view>
          <view class="policy-meta-row">
            <text class="policy-meta-k">执行时间</text>
            <text class="policy-meta-v is-strong">{{ currentDoc.effectiveAt }}</text>
          </view>
          <view class="policy-meta-row">
            <text class="policy-meta-k">涵盖范围</text>
            <text class="policy-meta-v">{{ currentDoc.scope }}</text>
          </view>
        </view>

        <view class="policy-tip">
          <YbIcon name="info" :size="22" />
          <text>小程序无法直接打开外部政府网站，可一键复制文号或官网地址到浏览器核验红头文件原文。</text>
        </view>

        <view class="policy-actions">
          <view class="yb-btn is-ghost policy-btn" hover-class="is-press" @click="copyText(currentDoc.docNo, '文件文号')">
            <YbIcon name="copy" :size="22" />
            <text>复制文号</text>
          </view>
          <view class="yb-btn policy-btn" hover-class="is-press" @click="copyText(currentDoc.url, '官网链接')">
            <YbIcon name="link" :size="22" />
            <text>复制青海医保局官网</text>
          </view>
        </view>
      </scroll-view>

      <!-- 全部文件清单 -->
      <scroll-view v-else scroll-y class="policy-body">
        <view class="policy-list-note">以下为青保查收录并交叉核验的全部公开医保政策文件依据，点击任意文号查看详情：</view>
        <view class="policy-list">
          <view
            v-for="row in listDocs"
            :key="row.id"
            class="policy-item"
            hover-class="is-press"
            :hover-stay-time="70"
            @click="selectDoc(row)"
          >
            <view class="policy-item-main">
              <view class="policy-item-top">
                <text class="policy-item-label">{{ row.label }}</text>
                <text class="policy-item-no">{{ row.docNo }}</text>
              </view>
              <text class="policy-item-title">{{ row.title }}</text>
              <text class="policy-item-date">{{ row.effectiveAt }}</text>
            </view>
            <YbIcon name="chevron-right" :size="24" />
          </view>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.policy-layer {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.policy-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.44);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.policy-sheet {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: 82vh;
  border-radius: 36rpx 36rpx 0 0;
  background: var(--yb-surface);
  border-top: 1rpx solid var(--yb-glass-border);
  box-shadow: 0 -16rpx 48rpx rgba(15, 23, 42, 0.18);
  overflow: hidden;
}

.policy-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  padding: 26rpx 28rpx 20rpx;
  border-bottom: 1rpx solid var(--yb-border);
}

.policy-head-left {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  color: var(--yb-primary);
  min-width: 0;
}

.policy-back,
.policy-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  background: var(--yb-level-track);
  color: var(--yb-text-2);
  flex: none;
}

.policy-head-title {
  color: var(--yb-text);
  font-size: 30rpx;
  font-weight: 740;
}

.policy-body {
  flex: 1;
  min-height: 0;
  max-height: 68vh;
  padding: 22rpx 28rpx calc(32rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.policy-doc-hero {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 22rpx 24rpx;
  border-radius: 24rpx;
  background: var(--yb-primary-soft);
  border: 1rpx solid var(--yb-chip-on-border);
}

.policy-doc-no {
  color: var(--yb-primary);
  font-size: 24rpx;
  font-weight: 720;
}

.policy-doc-title {
  color: var(--yb-text);
  font-size: 29rpx;
  font-weight: 720;
  line-height: 1.45;
}

.policy-meta-card {
  margin-top: 18rpx;
  padding: 8rpx 22rpx;
  border-radius: 22rpx;
  background: var(--yb-surface-subtle);
  border: 1rpx solid var(--yb-border);
}

.policy-meta-row {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 14rpx 0;
  border-bottom: 1rpx solid var(--yb-border);
}

.policy-meta-row:last-child {
  border-bottom: 0;
}

.policy-meta-k {
  color: var(--yb-text-4);
  font-size: 21rpx;
  font-weight: 600;
}

.policy-meta-v {
  color: var(--yb-text-2);
  font-size: 25rpx;
  line-height: 1.6;
}

.policy-meta-v.is-strong {
  color: var(--yb-now-strong);
  font-weight: 650;
}

.policy-tip {
  display: flex;
  align-items: flex-start;
  gap: 10rpx;
  margin-top: 16rpx;
  padding: 14rpx 18rpx;
  border-radius: 18rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-3);
  font-size: 22rpx;
  line-height: 1.55;
}

.policy-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14rpx;
  margin-top: 22rpx;
}

.policy-btn {
  gap: 8rpx;
  min-height: 82rpx;
  font-size: 25rpx;
}

.policy-list-note {
  margin-bottom: 14rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.55;
}

.policy-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.policy-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 18rpx 20rpx;
  border-radius: 20rpx;
  background: var(--yb-surface-subtle);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-4);
}

.policy-item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
}

.policy-item-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
}

.policy-item-label {
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-size: 22rpx;
  font-weight: 700;
}

.policy-item-no {
  color: var(--yb-text-3);
  font-size: 21rpx;
}

.policy-item-title {
  color: var(--yb-text);
  font-size: 25rpx;
  font-weight: 600;
  line-height: 1.45;
}

.policy-item-date {
  color: var(--yb-text-3);
  font-size: 21rpx;
}

@media (min-width: 751px) {
  .policy-layer {
    align-items: center;
    padding: 24px;
    box-sizing: border-box;
  }
  .policy-sheet {
    width: min(560px, 100%);
    max-height: 80vh;
    border-radius: 24px;
    border: 1px solid var(--yb-glass-border);
    box-shadow: 0 24px 64px rgba(15, 23, 42, 0.24);
  }
  .policy-head {
    padding: 18px 22px 14px;
  }
  .policy-head-title {
    font-size: 17px;
  }
  .policy-back,
  .policy-close {
    width: 34px;
    height: 34px;
    cursor: pointer;
  }
  .policy-body {
    padding: 18px 22px 22px;
  }
  .policy-doc-no { font-size: 13px; }
  .policy-doc-title { font-size: 16px; }
  .policy-meta-k { font-size: 12px; }
  .policy-meta-v { font-size: 14px; }
  .policy-tip { font-size: 12px; }
  .policy-btn { min-height: 44px; font-size: 14px; cursor: pointer; }
  .policy-item { padding: 14px 16px; border-radius: 16px; cursor: pointer; }
  .policy-item-label { font-size: 12px; padding: 2px 10px; }
  .policy-item-no, .policy-item-date { font-size: 12px; }
  .policy-item-title { font-size: 14px; }
}
</style>
