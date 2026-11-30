<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onUnload, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import DrugLabel from '../../components/DrugLabel.vue'
import ContentNotice from '../../components/ContentNotice.vue'
import HomePill from '../../components/HomePill.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import { useContentTranslation } from '../../lib/content'
import { fetchLabelProduct, unpackLabel, LABEL_ROWS, type DrugLabel as DrugLabelData } from '../../lib/data'
import { mergedDrugLabel } from '../../lib/drug-labels'
import { localeClass, t } from '../../lib/i18n'
import { enableShare, shareQuery } from '../../lib/share'
import { routeValue } from '../../lib/route'
import { applyChrome, themeMode } from '../../lib/theme'
const { ct, ctSoft } = useContentTranslation(true)
const drugId=ref('');const productId=ref('');const name=ref('')
const label=ref<DrugLabelData|null>(null);const loading=ref(false);const failed=ref(false);const partial=ref(false)
let serial=0;let alive=true
const hasLabel=computed(() => Boolean(label.value?.info) || Boolean(label.value && LABEL_ROWS.some(([,field]) => String(label.value?.[field] || ''))))
const tierNote=computed(() => label.value?.info ? '' : label.value?.tier==='B' ? t('label.tierB') : label.value?.tier==='C' ? t('label.tierC') : '')
async function loadLabel() {
  const run=++serial
  let currentName=name.value;let product;let data;let merged
  loading.value=true;failed.value=false;partial.value=false;label.value=null
  try {
    if (productId.value) {
      product=await fetchLabelProduct(productId.value)
      currentName=(product.fields['通用名称'] || []).join(' ')
      data=unpackLabel({schema:2,t:'A',name:currentName,cde:[],products:[{
        id:product.id,name:currentName,company:(product.fields['生产企业']||[]).join(' '),
        approval:(product.fields['批准文号']||[]).join(' '),strength:(product.fields['规格']||[]).join(' '),match:'same_name',
      }]})
    } else {
      merged=await mergedDrugLabel(drugId.value,currentName)
      data=merged.label
      currentName=currentName || data?.source || ''
      if (alive && run===serial) partial.value=merged.partial
    }
    if (alive && run===serial) { label.value=data;name.value=currentName }
  } catch { if (alive && run===serial) failed.value=true }
  finally { if (alive && run===serial) loading.value=false }
}
function browse() { uni.reLaunch({url:`/pages/index/index?scope=drug&q=${encodeURIComponent(name.value)}`}) }
function shareParams(): Record<string,string> {
  if (productId.value) return {product:productId.value}
  if (drugId.value) return {drug:drugId.value,name:name.value}
  return {}
}
onLoad((params) => {
  applyChrome();enableShare()
  drugId.value=routeValue(params?.drug);productId.value=routeValue(params?.product)
  name.value=routeValue(params?.name)
  if (!drugId.value && !productId.value) uni.reLaunch({url:`/pages/index/index?scope=drug&q=${encodeURIComponent(routeValue(params?.q))}`})
  else void loadLabel()
})
onShow(applyChrome)
onUnload(() => {alive=false;serial+=1})
onShareAppMessage(() => ({title:`${ct(name.value)} ${t('nav.label')}`.trim(),path:`/pkg-docs/label/label?${shareQuery(shareParams())}`}))
onShareTimeline(() => ({title:`${ct(name.value)} ${t('nav.label')}`.trim(),query:shareQuery(shareParams())}))
</script>
<template>
  <view class="yb-page label-page wide-data-page" :class="[{ 'theme-dark':themeMode==='dark' },localeClass]">
    <HomePill /><LocalApiBadge />
    <view class="label-hero label-main"><view class="label-hero-name">{{ name ? ctSoft(name) : t('nav.label') }}</view></view>
      <ContentNotice />
      <view v-if="loading" class="label-hint">{{ t('label.loading') }}</view>
      <view v-else-if="failed" class="label-hint">{{ t('label.failed') }}<button class="yb-btn is-ghost" @click="loadLabel">{{ t('audit.retry') }}</button></view>
      <template v-else>
        <view v-if="partial" class="label-tier">{{ t('library.partial') }}<button class="yb-btn is-ghost" @click="loadLabel">{{ t('audit.retry') }}</button></view>
        <view v-if="!hasLabel" class="label-hint">{{ t('label.missing') }}</view>
        <template v-else><view v-if="tierNote" class="label-tier">{{ tierNote }}</view><DrugLabel :label="label" /></template>
      </template>
      <button class="yb-btn is-ghost browse-labels" @click="browse">{{ t('library.browse') }} ›</button>
    <SiteFoot />
  </view>
</template>
<style lang="scss" scoped>
.label-page{padding:28rpx 24rpx calc(48rpx + env(safe-area-inset-bottom))}.label-hero{padding:8rpx 8rpx 20rpx}.label-hero-name{margin-top:8rpx;color:var(--yb-text);font-size:42rpx;font-weight:760;line-height:1.4;overflow-wrap:anywhere}.label-hint{padding:32rpx 24rpx;border:1rpx solid var(--yb-border);border-radius:20rpx;background:var(--yb-surface);color:var(--yb-text-3);font-size:26rpx;line-height:1.8;text-align:center;margin:20rpx 0}.label-tier{margin:16rpx 0;padding:18rpx 20rpx;border:1rpx solid var(--yb-border);border-radius:16rpx;background:var(--yb-primary-soft);color:var(--yb-primary);font-size:25rpx;line-height:1.8}.library-search{padding:24rpx;background:var(--yb-surface);border:1rpx solid var(--yb-border);border-radius:20rpx;margin-bottom:24rpx}.search-label{font-size:26rpx;color:var(--yb-text-2);margin-bottom:12rpx}.library-input{min-height:88rpx;padding:0 20rpx;border:1rpx solid var(--yb-border);border-radius:12rpx;color:var(--yb-text);font-size:27rpx;margin-bottom:20rpx}.library-count{font-size:25rpx;color:var(--yb-text-3);padding:8rpx}.library-hit{padding:24rpx;margin:16rpx 0;border:1rpx solid var(--yb-border);border-radius:20rpx;background:var(--yb-surface);overflow-wrap:anywhere}.hit-name{font-size:32rpx;font-weight:650;color:var(--yb-text);line-height:1.6}.hit-meta{font-size:25rpx;color:var(--yb-text-2);line-height:1.8;margin-top:8rpx}.hit-open{font-size:26rpx;color:var(--yb-primary);padding-top:16rpx}.browse-labels{margin-top:24rpx}.lang-bo .label-hero-name{font-size:38rpx;line-height:1.9}.lang-bo .hit-name,.lang-bo .hit-meta,.lang-bo .label-hint{line-height:2}
</style>
