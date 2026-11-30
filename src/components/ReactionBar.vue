<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { mpFeedback, mpVote } from '../lib/api'
import { t } from '../lib/i18n'
import type { SearchItem } from '../lib/types'
import YbIcon from './YbIcon.vue'

const props = defineProps<{ item: SearchItem }>()
const CLIENT_KEY = 'qhyb.client'
const mine = ref<'' | 'up' | 'down'>('')
const up = ref(0)
const down = ref(0)
const open = ref(false)
const text = ref('')
const sending = ref(false)
const voting = ref(false)
const note = ref('')
let revision = 0

function clientId() {
  const saved = uni.getStorageSync(CLIENT_KEY)
  if (typeof saved === 'string' && saved) return saved
  const next = `c${Date.now()}${Math.random().toString(16).slice(2)}`
  uni.setStorageSync(CLIENT_KEY, next)
  return next
}

watch(() => props.item.id, () => {
  revision += 1
  voting.value = false
  sending.value = false
  mine.value = ''
  up.value = 0
  down.value = 0
  open.value = false
  text.value = ''
  note.value = ''
})
onUnmounted(() => { revision += 1 })

async function vote(action: 'up' | 'down') {
  if (voting.value) return
  const ticket = revision
  const id = props.item.id
  voting.value = true
  const next = mine.value === action ? '' : action
  const previous = { mine: mine.value, up: up.value, down: down.value }
  let data: Awaited<ReturnType<typeof mpVote>> | null = null
  up.value += action === 'up' ? (next ? 1 : -1) : mine.value === 'up' ? -1 : 0
  down.value += action === 'down' ? (next ? 1 : -1) : mine.value === 'down' ? -1 : 0
  mine.value = next
  try {
    data = await mpVote({ id, action: next, client: clientId() })
    if (ticket !== revision) return
    up.value = data.up
    down.value = data.down
    mine.value = data.mine || ''
  } catch {
    if (ticket !== revision) return
    mine.value = previous.mine
    up.value = previous.up
    down.value = previous.down
    uni.showToast({ title: t('react.fail'), icon: 'none' })
  } finally {
    if (ticket === revision) voting.value = false
  }
}

async function send() {
  const body = text.value.trim()
  if (body.length < 2 || sending.value) return
  const ticket = revision
  sending.value = true
  note.value = ''
  try {
    await mpFeedback({
      id: props.item.id,
      code: props.item.code || '',
      name: props.item.name,
      text: body,
      client: clientId(),
      snapshot: {
        priceL3: props.item.priceL3 || '',
        priceL2: props.item.priceL2 || '',
        priceL1: props.item.priceL1 || '',
        payType: props.item.payType || '',
        status: props.item.status || '',
        executeAt: props.item.executeAt || '',
        stopAt: props.item.stopAt || '',
      },
    })
    if (ticket !== revision) return
    text.value = ''
    open.value = false
    uni.showToast({ title: t('react.sent'), icon: 'none' })
  } catch {
    if (ticket === revision) note.value = t('react.fail')
  } finally {
    if (ticket === revision) sending.value = false
  }
}
</script>

<template>
  <view class="react-wrap" :hover-stop-propagation="true" @click.stop>
    <view class="react-row">
      <text class="react-prompt">本条信息是否准确？</text>
      <view class="react-actions">
        <view class="vote-seg">
          <view
            class="vote-opt is-up"
            :class="{ 'is-on': mine === 'up' }"
            role="button"
            :aria-label="t('react.up')"
            :aria-pressed="mine === 'up'"
            :aria-disabled="voting"
            hover-class="is-press"
            :hover-stay-time="70"
            @click="vote('up')"
          >
            <YbIcon name="thumb-up" :size="26" />
            <text v-if="up" class="vote-num">{{ up }}</text>
          </view>
          <view class="vote-div" />
          <view
            class="vote-opt is-down"
            :class="{ 'is-on': mine === 'down' }"
            role="button"
            :aria-label="t('react.down')"
            :aria-pressed="mine === 'down'"
            :aria-disabled="voting"
            hover-class="is-press"
            :hover-stay-time="70"
            @click="vote('down')"
          >
            <YbIcon name="thumb-down" :size="26" />
            <text v-if="down" class="vote-num">{{ down }}</text>
          </view>
        </view>

        <view
          class="flag-pill"
          :class="{ 'is-on': open }"
          role="button"
          :aria-expanded="open"
          hover-class="is-press"
          :hover-stay-time="70"
          @click="open = !open"
        >
          <YbIcon name="message" :size="24" />
          <text>{{ t('react.flag') }}</text>
        </view>
      </view>
    </view>

    <view v-if="open" class="react-sheet">
      <textarea
        v-model="text"
        class="react-input"
        maxlength="400"
        :disabled="sending"
        :placeholder="t('react.placeholder')"
        :aria-label="t('react.placeholder')"
      />
      <view class="react-foot">
        <text v-if="note" class="react-err">{{ note }}</text>
        <text v-else class="react-hint">{{ t('react.hint') }}</text>
        <view
          class="react-submit"
          role="button"
          :aria-disabled="sending || text.trim().length < 2"
          :aria-busy="sending"
          :class="{ 'is-off': sending || text.trim().length < 2 }"
          hover-class="is-press"
          :hover-stay-time="70"
          @click="send"
        >{{ sending ? t('react.sending') : t('react.send') }}</view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.react-wrap {
  display: flex;
  flex-direction: column;
}

.react-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.react-prompt {
  color: var(--yb-text-3);
  font-size: 24rpx;
  font-weight: 500;
}

.react-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex: none;
}

.vote-seg {
  display: inline-flex;
  align-items: center;
  padding: 4rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  border: 1rpx solid var(--yb-border);
}

.vote-opt {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  min-width: 68rpx;
  height: 58rpx;
  padding: 0 16rpx;
  border-radius: 999rpx;
  color: var(--yb-text-3);
  transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
}

.vote-opt.is-press {
  transform: scale(0.92);
}

.vote-opt.is-up.is-on {
  background: var(--yb-pay-a-bg);
  color: var(--yb-pay-a-fg);
}

.vote-opt.is-down.is-on {
  background: var(--yb-rose-soft);
  color: var(--yb-rose);
}

.vote-div {
  width: 1rpx;
  height: 24rpx;
  background: var(--yb-border-strong);
}

.vote-num {
  font-size: 22rpx;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.flag-pill {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  height: 66rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: var(--yb-surface-subtle);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 23rpx;
  font-weight: 600;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.flag-pill.is-on {
  background: var(--yb-primary-soft);
  border-color: var(--yb-chip-on-border);
  color: var(--yb-primary);
}

.react-sheet {
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--yb-border);
}

.react-input {
  width: 100%;
  min-height: 136rpx;
  padding: 18rpx 20rpx;
  box-sizing: border-box;
  border-radius: 20rpx;
  border: 1rpx solid var(--yb-border);
  background: var(--yb-surface-subtle);
  color: var(--yb-text);
  font-size: 25rpx;
  line-height: 1.55;
}

.react-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  margin-top: 14rpx;
}

.react-hint {
  flex: 1;
  min-width: 0;
  color: var(--yb-text-4);
  font-size: 21rpx;
  line-height: 1.45;
}

.react-err {
  flex: 1;
  min-width: 0;
  color: var(--yb-danger);
  font-size: 22rpx;
}

.react-submit {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 64rpx;
  padding: 0 28rpx;
  border-radius: 999rpx;
  background: var(--yb-primary);
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 650;
}

.react-submit.is-off {
  background: var(--yb-level-track);
  color: var(--yb-text-4);
}

@media (min-width: 751px) {
  .react-prompt {
    font-size: 14px;
  }
  .vote-seg {
    padding: 3px;
  }
  .vote-opt {
    min-width: 40px;
    height: 34px;
    padding: 0 11px;
    gap: 5px;
  }
  .vote-div {
    height: 16px;
  }
  .vote-num {
    font-size: 12px;
  }
  .flag-pill {
    height: 40px;
    padding: 0 14px;
    gap: 6px;
    font-size: 13px;
  }
  .react-input {
    min-height: 84px;
    padding: 12px 14px;
    border-radius: 14px;
    font-size: 14px;
  }
  .react-hint,
  .react-err {
    font-size: 12px;
  }
  .react-submit {
    min-height: 36px;
    padding: 0 18px;
    font-size: 13px;
  }
}

@media (hover: hover) and (pointer: fine) {
  .vote-opt:not(.is-on):hover {
    background: var(--yb-surface-subtle);
    color: var(--yb-text);
  }
  .flag-pill:not(.is-on):hover {
    border-color: var(--yb-chip-on-border);
    color: var(--yb-primary);
  }
}
</style>
