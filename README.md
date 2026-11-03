# 微信小程序

2026-10-24 折叠屏内屏与 PC 宽屏分栏修复版：微信构建、TypeScript 与 ES5 检查通过；搜索结果在宽屏双列显示，首页与详情等页面使用居中阅读容器，手机端保持单列。微信开发版 **1.2.13 已上传**（811,117 Byte），回执 `G:\QYB\tmp\responsive-audit-20261024-r2\miniapp-upload-responsive-1.2.13.json`，冻结目录 `G:\QYB\tmp\miniapp-responsive-release-1.2.13`。未提审或发布正式版。

2026-10-24 折叠屏与 PC 响应式重构（UI/UX Pro Max）：修正全局 750px 宽屏限制，内屏/平板使用 1280px 阅读容器，PC 使用 1440px 外框和 1180px 内容列；检索结果在 900px 以上变为双列卡片，首页快捷入口、图谱、药典、参考资料、详情和我的页面统一居中并保留安全区。新增 884px 内屏与 1440px PC 的 26/26 页面审计；手机中英藏 39/39 页面审计通过，TypeScript、微信构建和 ES5 检查通过。H5 首页/查询回归及 UI 操作检查通过；线上完整数据回归中有 6 个既有关联/混合结果断言受接口数据变化影响，未改动业务数据。微信开发版 **1.2.12 已上传**（781,603 Byte），回执 `G:\QYB\tmp\responsive-audit-20261024\miniapp-upload-responsive-1.2.12.json`，冻结目录 `G:\QYB\tmp\miniapp-responsive-release-1.2.12`。未提审或发布正式版。

2026-10-20 登录页紧凑重构（UI/UX Pro Max）：去掉大头像、表单卡片、阴影和重复文案；昵称与可选头像横排，协议在登录按钮下方收成一行（窄屏及大字自然换行），小复选框保留 44px 触摸区。昵称在勾选前仅使用普通文本输入，选择后才启用微信昵称与头像接口；点击登录或协议链接均不自动勾选。22/22 项 H5 页面与隐私交互、29 项同意/微信隐私/会话/注册重试检查，以及 TypeScript、微信构建和 ES5 检查通过。冻结包 `G:\QYB\tmp\miniapp-login-compact-release-1.2.11`，截图与记录 `G:\QYB\tmp\login-ui-compact-20261020`。开发版 **1.2.11 已成功上传**（777,774 Byte），回执 `G:\QYB\tmp\login-ui-compact-20261020\miniapp-upload-compact-1.2.11.json`；原生自动化仍受工具桥超时影响，未计为通过。未提审或发布正式版。

2026-10-20 登录页视觉重做：缩小头像并使用青保查品牌图，统一白色表单卡片、协议阅读按钮、昵称输入和登录按钮，减少说明文字与空白，保留默认不勾选、独立阅读及拒绝入口。开发版 **1.2.10 已上传**（777,348 Byte），回执 `G:\QYB\tmp\login-ui-redesign-20261020\miniapp-upload-login-ui-1.2.10.json`。19/19 项 H5 布局和隐私交互检查通过，覆盖 320px、横屏、深色及中英藏页面，TypeScript 与冻结包 ES5 检查通过。截图和报告位于 `G:\QYB\tmp\login-ui-redesign-20261020`。未提交审核或发布正式版。

2026-10-20 隐私整改：移除“提交即表示已阅读”等默认同意表述，协议默认不勾选；新增无需登录的《用户服务协议》《隐私政策》全文、暂不同意返回及撤回同意入口。未主动选择前不发起登录、注册或恢复旧版会话，头像和昵称接口在选择前不可用；旧 token 不作为同意证明。仅主动勾选并提交后记录 2026-10-20 版同意及时间。55 项控制器、会话、重试及 H5 交互检查通过，TypeScript 和最终微信包 ES5 检查通过。整改开发版 **1.2.9 已成功上传**（776,087 Byte），回执 `G:\QYB\tmp\privacy-rectification-20261020\miniapp-upload-privacy-1.2.9.json`。微信原生确认默认未勾选、未勾选登录拦截和独立协议阅读；完整原生自动化受页面返回时工具桥超时影响，未计为全通过。公众平台尚未登录，本次尚未提交审核或发布正式版。冻结目录 `G:\QYB\tmp\miniapp-privacy-release-1.2.9`，记录和审核说明 `G:\QYB\tmp\privacy-rectification-20261020`。

2026-10-18：微信开发版 **1.2.8** 已上传（760,082 Byte）。新增检验相关症状与症状查检验，支持完整分页、目录版本校验、失败重试和深色界面；线上桥接覆盖全部 1,079 项在用检验，目录版本 `v20261017184501-99e1a19cb96f`。H5 交互 9/9、微信原生 4/4、两站 HTTPS 32/32 检查通过，TypeScript 与冻结包 ES5 检查通过。上传回执 `G:\QYB\tmp\miniapp-upload-kg-1.2.8.json`，冻结目录 `G:\QYB\tmp\miniapp-kg-release-1.2.8`，发布记录 `G:\QYB\tmp\kg-release-20261018`。此为开发版，未提审或发布正式版。

独立 uni-app Vue 3 工程，使用 [Wot UI](https://wot-ui.cn/)（npm：`@wot-ui/ui`）。不替换线上 React 站点 `qhyb.online`。

2026-10-16：移除首页独立药典入口，DrugSpec 全库并入原有搜索框的“全部 / 药品”结果列表。支持药品名、商品名、厂家、批准文号和规格；保留原有医保目录、说明书关联及 CDE 批准适应症。全库 125,742 份产品归档、20,119 个规范化名称，原文逐条校验完整入库，产品按厂家、文号和规格分别阅读。加载提示改为延迟出现的轻量转圈与文字，移除横向进度条。

本轮 UI/操作审计修复了窄屏筛选、藏文横屏隐私弹窗、长篇依据滚动、触摸区域、注册晚响应和详情跳转。H5 24/24 交互检查、全部页面多语言布局、微信原生导航/说明书/图谱及新增筛选与隐私检查通过。审计记录 `G:\QYB\tmp\miniapp-ui-operations-audit-2026-10-16.md`。本次微信开发版 **1.2.7**（766,894 Byte）已上传，回执 `G:\QYB\tmp\miniapp-upload-ui-operations-1.2.7.json`；正式版尚未提审或发布。

本次微信开发版为 **1.2.6**（2026-10-16，744,428 Byte），上传回执 `G:\QYB\tmp\miniapp-upload-ui-audit-1.2.6.json`。覆盖全部 12 个页面，修复窄屏/横屏溢出、按钮触摸区域、深色对比度、多语言标题回退、深链返回、参考资料重试与分页竞态、投票/反馈旧响应回写、规范搜索状态及关联浏览跳转；目录索引分批建立，关联名称复用已有缓存。中英藏竖屏、横屏、130% 大字及减少动态效果共 78/78 组布局检查通过，最终微信原生导航 5/5、说明书 7/7 与图谱 3/3 通过；TypeScript、H5、微信构建及 ES5 检查通过。冻结上传目录 `G:\QYB\tmp\miniapp-ui-release-1.2.6` 的 170 个编译文件与工程产物逐一比对一致，避免开发工具原工程缓存异常影响上传。审计记录 `G:\QYB\tmp\miniapp-ui-audit-2026-10-16.md`。正式版尚未提审或发布。

上一开发版 **1.2.5**（733,319 Byte）已移除说明书和 CDE 资料中的“复制来源网址”按钮及复制逻辑，保留原文和归档日期。后台说明书库已部署并通过 HTTPS 验证，数据库首次发布备份后缀 `.before-labels-20261016-022254`，接口排序更新备份后缀 `.before-labels-20261016-024127`。数据库审计记录 `G:\QYB\tmp\miniapp-audit-2026-10-16.md`。

药典详情及已有来源链接保留，支持四部筛选、正文检索、母子条目与通则跳转；10,784 是搜索入口数，并非官方品种数。第三部依现有缺页扫描保留，OCR 文字仍需对照原书校对。AI 解读继续不显示出处按钮、缺失字段列表、问一问或提问框，没有可显示正文时整块隐藏。

2026-10-15 审计：修复连续检索与分页竞态、英文别名匹配、坏数据包与详情失败重试、跨午夜状态、登录退出及并发 401 竞态、注册头像读取、AI/药典/参考资料旧响应回写、图谱首次渲染前查询画布，以及微信 ES5 转换中的四处变量遮蔽风险。技术规范线上流程 26/26、参考资料线上流程 37/37、查询和会话回归、药典与隐私页面、微信原生中英藏检索及药典、图谱进入详情后返回均通过。TypeScript 与最终微信包 ES5 检查通过。详情见 `G:\QYB\tmp\miniapp-audit-2026-10-15.md`。微信图谱验收新增 `node scripts/check_graph_wechat.mjs`，使用自动化端口 9431。

2026-10-13 次数限制：小程序不再按本地剩余次数拦截查询，是否允许查询由后台决定。线上设置 `QHYB_QUERY_LIMIT_ENABLED=0` 暂时关闭限制，已注册用户查询不扣次数；原余额和会员规则保留。接口返回 `quota.limitsEnabled=false` 时，“我的”显示“不限次”，隐藏每日用量及广告换次数入口。旧客户端接收兼容余量，避免原余额为零继续拦截。后台恢复限制时设为 `1` 并重启 API，无需重新发布小程序。

药典接口：`/api/pharmacopoeia/{stats,search,document,page}`；阅读正文和来源页使用 `format=reader`。来源页目前为 OCR 文字，不提供 PDF 原图。完整数据库及服务部署工具位于 `G:\QYB`，见 `data/pharmacopoeia/使用说明.md`。

药典验收：H5 构建后运行 `node scripts/check_pharmacopoeia.mjs`（`PHARMA_API` 指向本地或线上 API）；微信开发者工具开启 `--auto-port 9431` 后运行 `node scripts/check_pharmacopoeia_wechat.mjs` 验证真实编译页面与线上全库。开发版上传不等于正式版本发布。

```bash
cd miniapp
pnpm install
pnpm run build:mp-weixin
```

Windows 上不要在 `H:` 用 npm 11 装依赖（会写出空 `node_modules`）。本机工作树在 `G:\qhyb-miniapp`（pnpm；本机没有全局 pnpm，用 `corepack pnpm ...`）。

用微信开发者工具打开 `dist/build/mp-weixin`（开发：`pnpm run dev:mp-weixin` → `dist/dev/mp-weixin`）。AppID `wx38caf724f6f31625`。

无头核对：`corepack pnpm exec uni build -p h5 && node scripts/check_h5.mjs` —— 把同一套页面编到 H5，在 headless Edge 里验首页计数、药品搜索、hop 过滤，断言只查结果区，不查搜索框。

隐私授权使用注册页的 `PrivacyPrompt` 和微信原生同意按钮；`onNeedPrivacyAuthorization` 接收的是函数回调。普通点击、打开协议失败不能授权，页面隐藏/卸载会拒绝尚未结束的请求。`node scripts/check_privacy.mjs` 验证状态逻辑；H5 构建后 `node scripts/check_privacy_ui.mjs` 以模拟 SDK 事件验证三语言 375px 页面；`check_privacy_wechat.mjs` 检查真实编译模块、WXML 并截取原生渲染，不能代替真机同意流程。当前模拟器端口默认 9432，可用 `QHYB_AUTOMATION_PORT` 覆盖。

全套核对：`node scripts/run_checks.mjs`（串行跑 `scripts/check_*.mjs`，单个超过 12 分钟自动杀掉，可加关键词只跑一部分，如 `run_checks.mjs spec hc`）。微信模拟器那三项要先起自动化，而且同一个项目只能有一个实例：先 `cli.bat auto --project G:\qhyb-miniapp --auto-port 9431` 跑 `check_wechat_search`／`check_wechat_terms`／`check_wechat_feedback`，再换 `--auto-port 9432` 跑 `check_privacy_wechat`；两个实例同时开着，后起的会把先起的顶掉，那两个脚本会 0 秒断连。刚起好的实例逻辑层还没热身，头一两次 RPC 可能被桥回 `timeout waiting for automator response`，所以 `check_privacy_wechat` 先空转等它能答话再开验。

H5 那批检查的端口一律 `await freePort()`（见 `scripts/h5env.mjs`），不要写回 `8990 + Math.random() * 80` 那种随机号：本机常驻程序占着其中某个号时（2026-09-25 撞到 9012 上的 ASUS ArmourySocketServer）会 `EADDRINUSE` 崩在启动那一步，0 秒失败、没有输出，和「端口没起」长得一样，白查一轮。

2026-09-25 最新上传为开发版 **1.1.18**（556038 Byte，回执 `G:\QYB\tmp\miniapp-upload-1.1.18.json`）；上一版 1.1.17 是 553603 Byte。这一版修「返回」：分享卡和扫码进来的页面（项目详情 / 关联网络 / 技术规范 / 药品说明书 / 登录）微信给的页面栈里只有这一页，原生返回箭头会**退出小程序**，而 `uni.navigateBack` 在单页栈上是静默空操作 —— 实测栈和当前页都不变、`fail` 不触发、自动化连接也不断，所以 `register.vue` 原来那句「navigateBack 失败就兜底」是死代码。现在这几页用 `lib/nav.ts` 先看栈：有上一页才 `navigateBack`，只有这一页就 `switchTab` 回查询页，并在左上角画一颗「返回首页」胶囊（`components/HomePill.vue`）。胶囊只在单页栈上出现，有上一页时不显示，搜索结果页的顶栏不受影响。平台上**没有**「让原生导航栏画一个返回首页按钮」的 API：基础库 3.17.3 的 `wx` 上只有 `hideHomeButton`，没有 `showHomeButton`（2026-09-25 在模拟器里对着 749 个 `wx` 键查过）。上传不等于提审或正式发布。平台隐私设置修订草稿在 `G:\QYB\微信平台发布材料-2026-09-23`，待实际数据存放地区及保存策略核实。CLI 的 `upload`／`preview` 可以和 `auto` 起的自动化实例并存（都走 IDE 的 3800 端口），不用先停掉自动化。

1.1.17（553603 Byte）把技术规范做成搜索时与药品、诊疗项目平级的第五栏（首页与搜索页的范围栏），命中线上规范库并以普通结果卡渲染（靛色「技术规范」标记 + 编号 + 页码 + 赞/踩/反馈），点整张卡进规范原文页；规范不并入本地目录的 `hits`，「全部」档的分档计数与顺序不受影响，其他档里原有的规范小节保留为兜底。

微信的 `setClipboardData`／`getClipboardData` 属于隐私接口：用户没同意隐私协议时**调用直接失败**，实测 `errno 104 privacy permission is not authorized`（2026-09-25 在模拟器里验到）。复制类按钮一律要接 `fail` 并把内容直接显示出来，否则点了什么都不发生（「反馈微信无效」就是这个）。同意只能来自原生 `agreePrivacyAuthorization` 按钮，模拟器里改不动，所以这类分支在检查里要打桩成成功／失败各跑一遍（`scripts/check_wechat_feedback.mjs`）。

## 小程序端的坑：不要用 for...of / 别在块里声明局部量

微信开发者工具会把 ES6 降到 ES5。降级时 `for (const x of xs)` 会变成**函数作用域**的 `var x`，而压缩器是照着 ES6 的块级作用域取名的 —— 一旦循环变量和某个模块级绑定重名，提升上来的 `var` 就会把同一个函数里更早的引用顶成 `undefined`。症状是 `Cannot read properties of undefined (reading 'xxx')`，而且 H5 构建完全复现不出来。

实际踩过：`relatedOf` 里 `for (const edge of edges)` 与 types 模块重名，`isDrug` 崩。同类还有 `try` 块里 `const r = await ...` 把模块引用的名字顶掉，导致 `catch` 里的 `failMessage` 失效。

规避方式：

- 遍历用 `forEach` / `map` / `some` —— 回调参数在嵌套函数作用域里，不受降级影响。
- 结果变量声明在 `try` 外面（`let x; try { x = await ... }`），不要 `try { const x = await ... }`。

改完必须跑守卫生效检查：

```bash
corepack pnpm run build:mp-weixin && node scripts/check_es5_shadow.mjs
```

它会报出"某个函数既引用了模块级绑定、又在嵌套块里声明了同名变量"的地方。`common/vendor.js` 是框架预构建产物，已跳过。

数据走 `https://qhyb.lynkco.site/data/{meta,search,usage,d/*.json}`，账号接口走同域 `/api/mp/*`。`qhyb.lynkco.site` 已备案；`qhyb.online` 未备案，不要当小程序合法域名。公众平台 request 合法域名配 `https://qhyb.lynkco.site`。源码在 `src/`。

功能：

- 启动时 `wx.login` → `POST /api/mp/login`，会话 token 存在本地。
- 「我的」里配置医院等级（三级/二级/一级），查询和详情只显示该等级价格。
- 每日签到写入服务端；激励广告位预留，未接 SDK。

Excel「备注」展示在结果卡和详情；类别「使用说明」来自 `usage.json`，不要混成备注。查询页无导出。
2026-10-24 折叠屏内屏与 PC 宽屏分栏修复版：微信构建、TypeScript 与 ES5 检查通过；搜索结果在宽屏双列显示，首页与详情等页面使用居中阅读容器，手机端保持单列。微信开发版 **1.2.13 已上传**（811,117 Byte），回执 `G:\QYB\tmp\responsive-audit-20261024-r2\miniapp-upload-responsive-1.2.13.json`，冻结目录 `G:\QYB\tmp\miniapp-responsive-release-1.2.13`。未提审或发布正式版。
