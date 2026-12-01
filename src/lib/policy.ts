import { remoteConfig } from './remoteConfig'
import type { PriceEvent, SearchItem } from './types'
import { isConsumable, isDrug } from './types'

export type PolicyDoc = {
  id: string
  /** 统一标准简称：XXXX年XX号文件 */
  label: string
  /** 正式发文字号，如 青医保局发〔2026〕25号 */
  docNo: string
  /** 正式文件标题 */
  title: string
  /** 发文机关 */
  issuer: string
  /** 执行时间说明 */
  effectiveAt: string
  /** 适用范围说明 */
  scope: string
  /** 官方公开检索页（小程序内提供一键复制以便浏览器打开） */
  url: string
  /** 服务端下发的生效日期匹配正则（可选） */
  datePatterns?: string[]
}

const QINGHAI_YBJ_URL = 'https://ybj.qinghai.gov.cn/'

export const POLICY_DOCS: PolicyDoc[] = [
  {
    id: 'qh-2026-25',
    label: '2026年25号文件',
    docNo: '青医保局发〔2026〕25号',
    title: '青海省医疗保障局关于调整检验类等医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2026年12月1日起执行',
    scope: '检验类、民族医医疗服务、药学类等项目规范整合及医保支付类别调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2026-20',
    label: '2026年20号文件',
    docNo: '青医保局发〔2026〕20号',
    title: '青海省医疗保障局关于调整消化系统类等医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2026年8月1日（第一批）、2026年9月1日（第二批）执行',
    scope: '第一批：消化系统类、血管淋巴系统类、手术和治疗辅助操作类；第二批：口腔类、一般治疗类、颌面外科类',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2026-9',
    label: '2026年9号文件',
    docNo: '青医保局发〔2026〕9号',
    title: '青海省医疗保障局关于调整病理类等医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2026年6月1日起执行',
    scope: '病理类、物理治疗类、药学类、综合诊查类、耳鼻喉类等 419 项价格及医保支付类别调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-46',
    label: '2025年46号文件',
    docNo: '青医保局发〔2025〕46号',
    title: '青海省医疗保障局关于调整部分医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年12月31日、2026年1月31日、2026年2月28日分三批执行',
    scope: '血液/心血管/神经/精神、妇科/眼科/耳鼻喉/呼吸/骨骼肌肉、康复/泌尿/体被/疝与甲乳等类别立项指南落地',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-38',
    label: '2025年38号文件',
    docNo: '青医保局发〔2025〕38号',
    title: '青海省医疗保障局关于规范调整民族医等部分医疗服务价格项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年11月1日起执行',
    scope: '民族医医疗服务等部分项目价格及支付类别调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-37',
    label: '2025年37号文件',
    docNo: '青医保局发〔2025〕37号',
    title: '青海省医疗保障局关于开展医疗服务价格规范治理调整部分检验项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年10月15日起执行',
    scope: '实验室诊断等部分项目规范治理调价',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-31',
    label: '2025年31号文件',
    docNo: '青医保局发〔2025〕31号',
    title: '青海省医疗保障局关于调整透析类医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年9月1日起执行',
    scope: '透析类医疗服务价格项目规范整合及政府指导价、医保支付类别调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-23',
    label: '2025年23号文件',
    docNo: '青医保局发〔2025〕23号',
    title: '青海省医疗保障局关于调整放射检查等医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年7月1日起执行',
    scope: '放射检查、放射治疗、超声检查、综合诊查、中医特殊疗法、中医骨伤、麻醉、精神治疗等类别整合',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-12',
    label: '2025年12号文件',
    docNo: '青医保局发〔2025〕12号',
    title: '青海省医疗保障局关于调整部分医疗服务价格项目及医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年4月1日起执行',
    scope: '综合医疗服务、实验室诊断、影像学诊断、临床诊断与治疗及民族医等项目调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2025-3',
    label: '2025年3号文件',
    docNo: '青医保局发〔2025〕3号',
    title: '青海省医疗保障局关于规范治理及调整部分医疗服务价格项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年1月20日起执行',
    scope: '综合医疗服务、实验室诊断、影像学、临床诊疗、中医及民族医等医疗服务价格调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2024-227',
    label: '2024年227号文件',
    docNo: '青医保局发〔2024〕227号',
    title: '青海省医疗保障局关于调整部分临床非手术治疗等医疗服务价格项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年1月1日起执行',
    scope: '临床非手术治疗等项目价格及医保支付政策调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2024-210',
    label: '2024年210号文件',
    docNo: '青医保局发〔2024〕210号',
    title: '青海省医疗保障局关于调整部分医疗服务价格项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年1月1日起执行',
    scope: '综合医疗服务、临床手术治疗、民族医等项目调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2024-200',
    label: '2024年200号文件',
    docNo: '青医保局发〔2024〕200号',
    title: '青海省医疗保障局关于开展部分检验类医疗服务价格规范治理的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2025年1月1日起执行',
    scope: '实验室诊断等检验项目价格规范治理',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2024-73',
    label: '2024年73号文件',
    docNo: '青医保局发〔2024〕73号',
    title: '青海省医疗保障局关于调整部分实验室诊断项目价格的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2024年10月31日起执行',
    scope: '实验室诊断项目价格规范调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2024-50',
    label: '2024年50号文件',
    docNo: '青医保局发〔2024〕50号',
    title: '青海省医疗保障局关于调整部分医疗服务项目医保支付类别的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2024年10月1日起执行',
    scope: '临床手术治疗、民族医等项目医保支付类别调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2024-25',
    label: '2024年25号文件',
    docNo: '青医保局发〔2024〕25号',
    title: '青海省医疗保障局关于调整民族医等医疗服务价格项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2024年6月1日起执行',
    scope: '民族医医疗服务价格项目调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-2023-51',
    label: '2023年51号文件',
    docNo: '青医保局发〔2023〕51号',
    title: '青海省医疗保障局关于调整部分综合医疗服务价格项目的通知',
    issuer: '青海省医疗保障局',
    effectiveAt: '2023年执行',
    scope: '综合医疗服务等项目价格调整',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'nhsa-2025-drug',
    label: '2025年33号文件',
    docNo: '医保发〔2025〕33号',
    title: '国家基本医疗保险、工伤保险和生育保险药品目录（2025年）',
    issuer: '国家医疗保障局、人力资源社会保障部（青海省同步执行）',
    effectiveAt: '2026年1月1日起执行',
    scope: '西药、中成药、协议期内谈判/竞价药品及中药饮片医保目录',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'drug-selfpay-2026-11',
    label: '2026年11月自费药参考',
    docNo: '2026年11月国家医保药品编码全量库（目录外参考）',
    title: '2026年11月药品编码全量库未标示甲/乙类药品参考清单',
    issuer: '国家医保药品编码库公开导出整理（非青海省医保局单独发文）',
    effectiveAt: '2026年11月参考',
    scope: '仅作目录外自费药检索与商品名对照参考，不包含支付比例，实际报销请以青海省现行医保目录为准',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-hc-compendium',
    label: '青海省耗材目录汇编',
    docNo: '青海省医保医用耗材目录（2017—2026年汇编）',
    title: '青海省医保医用耗材及挂网采购、带量采购中选结果公开汇编',
    issuer: '青海省医疗保障局 / 青海省药品采购中心',
    effectiveAt: '持续更新至 2026 年',
    scope: '医保医用耗材目录编码、第 6~54 批挂网采购产品及省际联盟带量采购中选结果',
    url: QINGHAI_YBJ_URL,
  },
  {
    id: 'qh-master',
    label: '青海省医疗服务价格总表',
    docNo: '青海省公立医疗机构医疗服务价格项目汇编',
    title: '青海省公立医疗机构基本医疗服务价格项目及医保支付类别现行总表',
    issuer: '青海省医疗保障局',
    effectiveAt: '现行基准目录（历次文件动态修订）',
    scope: '全省公立医疗机构三级、二级、一级医院医疗服务政府指导价基准目录',
    url: QINGHAI_YBJ_URL,
  },
]

const DOC_BY_ID = new Map<string, PolicyDoc>()
POLICY_DOCS.forEach((doc) => {
  DOC_BY_ID.set(doc.id, doc)
})

export function allPolicyDocs(): PolicyDoc[] {
  const remote = remoteConfig.value.policyDocs
  return remote && remote.length ? remote : POLICY_DOCS
}

function docMap(): Map<string, PolicyDoc> {
  const remote = remoteConfig.value.policyDocs
  if (!remote || !remote.length) return DOC_BY_ID
  const map = new Map<string, PolicyDoc>(DOC_BY_ID)
  remote.forEach((doc) => {
    map.set(doc.id, doc)
  })
  return map
}

function findByYearNo(year: string, num: string): PolicyDoc {
  const key = `qh-${year}-${num}`
  const known = docMap().get(key)
  if (known) return known
  return {
    id: key,
    label: `${year}年${num}号文件`,
    docNo: `青医保局发〔${year}〕${num}号`,
    title: `青海省医疗保障局 ${year}年第${num}号公开文件`,
    issuer: '青海省医疗保障局',
    effectiveAt: `${year}年发布`,
    scope: '青海省医疗服务价格项目及医保支付类别调整文件',
    url: QINGHAI_YBJ_URL,
  }
}

/** 从一段文本（executeAt / stopAt / history.at / remark）解析出全部政策文件。 */
export function parsePoliciesFromText(text: string): PolicyDoc[] {
  const raw = String(text || '').trim()
  if (!raw) return []
  const byId = docMap()
  const out: PolicyDoc[] = []
  const seen = new Set<string>()
  const push = (doc: PolicyDoc | undefined) => {
    if (!doc || seen.has(doc.id)) return
    seen.add(doc.id)
    out.push(doc)
  }

  // 1. 显式文号：「2025年46号文」「2024年200号」「青医保局发〔2026〕25号」
  const explicitRe = /(?:(?:青医保局发|青医保发|医保发)[〔\[（(]?)?(20\d{2})(?:[〕\]）)]|年)\s*(\d{1,3})\s*号(?:文件|文)?/g
  let match: RegExpExecArray | null = null
  while ((match = explicitRe.exec(raw)) !== null) {
    push(findByYearNo(match[1], match[2]))
  }

  // 补充：「37号文2025.10.15执行」这类先写号文再写年份的写法
  const shortNoMatch = raw.match(/(?:^|[，。；,\s])(\d{1,3})号文?(?:[^0-9]*(20\d{2}))/)
  if (shortNoMatch) {
    push(findByYearNo(shortNoMatch[2], shortNoMatch[1]))
  }

  // 2. 服务端下发的动态日期匹配规则
  allPolicyDocs().forEach((doc) => {
    if (!doc.datePatterns || !doc.datePatterns.length) return
    doc.datePatterns.forEach((pat) => {
      try {
        if (new RegExp(pat).test(raw)) push(doc)
      } catch {
        /* ignore */
      }
    })
  })

  // 3. 本地兜底日期节点反推对应文件
  if (/2026\.12\.1/.test(raw)) push(byId.get('qh-2026-25'))
  if (/2026\.[89]\.1/.test(raw)) push(byId.get('qh-2026-20'))
  if (/2026\.6\.1/.test(raw)) push(byId.get('qh-2026-9'))
  if (/2025\.12\.31|2026\.1\.31|2026\.2\.28/.test(raw)) push(byId.get('qh-2025-46'))
  if (/2025\.11\.1/.test(raw)) push(byId.get('qh-2025-38'))
  if (/2025\.10\.15/.test(raw)) push(byId.get('qh-2025-37'))
  if (/2025\.9\.1/.test(raw)) push(byId.get('qh-2025-31'))
  if (/2025\.7\.1/.test(raw)) push(byId.get('qh-2025-23'))
  if (/2025\.4\.1/.test(raw)) push(byId.get('qh-2025-12'))
  if (/2025\.1\.20/.test(raw)) push(byId.get('qh-2025-3'))
  if (/2024\.10\.31/.test(raw)) push(byId.get('qh-2024-73'))
  if (/2024\.10\.1/.test(raw)) push(byId.get('qh-2024-50'))
  if (/2024\.6\.1/.test(raw)) push(byId.get('qh-2024-25'))
  if (/总表/.test(raw)) push(byId.get('qh-master'))

  return out
}

/** 汇总某一条目对应的全部政策文件来源（统一格式 XXXX年XX号文件，去重）。 */
export function resolveItemPolicies(item: SearchItem, history: PriceEvent[] = []): PolicyDoc[] {
  const byId = docMap()
  const out: PolicyDoc[] = []
  const seen = new Set<string>()
  const addList = (list: PolicyDoc[]) => {
    list.forEach((doc) => {
      if (seen.has(doc.id)) return
      seen.add(doc.id)
      out.push(doc)
    })
  }

  if (isDrug(item)) {
    const remotePolicyId = remoteConfig.value.drugKinds?.[item.kind]?.policyId
    if (remotePolicyId && byId.has(remotePolicyId)) {
      addList([byId.get(remotePolicyId)!])
      return out
    }
    if (item.kind === 'selfpay') {
      const spDoc = byId.get('drug-selfpay-2026-11')
      if (spDoc) addList([spDoc])
      return out
    }
    const drugDoc = byId.get('nhsa-2025-drug')
    if (drugDoc) addList([drugDoc])
    addList(parsePoliciesFromText(item.executeAt || ''))
    addList(parsePoliciesFromText(item.remark || ''))
    return out
  }

  if (isConsumable(item)) {
    addList(parsePoliciesFromText(item.source || ''))
    addList(parsePoliciesFromText(item.remark || ''))
    const hcDoc = byId.get('qh-hc-compendium')
    if (hcDoc) addList([hcDoc])
    return out
  }

  addList(parsePoliciesFromText(item.executeAt || ''))
  addList(parsePoliciesFromText(item.stopAt || ''))
  history.forEach((row) => {
    addList(parsePoliciesFromText(row.at || ''))
  })
  addList(parsePoliciesFromText(item.remark || ''))

  if (!out.length) {
    const masterDoc = byId.get('qh-master')
    if (masterDoc) addList([masterDoc])
  }
  return out
}

/** 单条历史记录对应的首要政策文件（用于时间线右侧可点击徽标）。 */
export function primaryPolicyForEvent(at: string, item?: SearchItem | null): PolicyDoc | null {
  const fromAt = parsePoliciesFromText(at)
  if (fromAt.length) return fromAt[0]
  if (item && /总表/.test(at)) return docMap().get('qh-master') || null
  if (item && !at && item.executeAt) {
    const fromExec = parsePoliciesFromText(item.executeAt)
    if (fromExec.length) return fromExec[0]
  }
  return null
}

/** 规范化显示时间文本中的文号（把「2025年46号文」统一成「2025年46号文件」）。 */
export function formatPolicyDateLabel(at: string): string {
  const raw = String(at || '').trim()
  if (!raw) return ''
  return raw.replace(/(20\d{2}年\d{1,3}号)(?:文)?(?!件)/g, '$1文件')
}
