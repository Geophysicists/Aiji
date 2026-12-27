# `app-release+1.apk` 全功能深度拆解报告（复现目标：Ai 记 / Aiji 网页工作台）

> [!NOTE]
> 通过对 `app-release+1.apk`（69.2 MB）进行解包及对 `libapp.so` Dart AOT Snapshot（VM + Isolate 字符串簇、200 个 `package:guiwu/*` 模块符号、SQLite 建表与迁移语句）和内置资产包的逆向提取，完整还原了原应用（**归否 / package:guiwu**）的技术栈、数据模型、核算公式与全部交互细节。

---

## 一、 原生 APK 技术栈与内置资源概览

| 维度 | 拆解结果 |
| :--- | :--- |
| **应用框架** | Flutter (`libflutter.so` + `libapp.so`, GetX 状态与路由管理 `package:get`) |
| **本地存储** | SQLite (`sqflite`, 13 张核心业务表 + 增量迁移) + `SharedPreferences` |
| **端侧 AI / 图像** | `u2netp_320.tflite` (`tflite_flutter` 显著性主体抠图)、`libtesseract.so` + `libleptonica.so` (`flutter_tesseract_ocr` 订单截图端侧文字识别)、`pro_image_editor`（裁剪/旋转/滤镜/调色） |
| **可视化与交互** | `fl_chart`（折线图/柱状图/饼图）、`flutter_chat_ui`（AI 复盘对话）、自由画布拖拽缩放旋转（置物墙） |
| **外部开放接口** | `open.er-api.com/v6/latest/CNY`（实时参考汇率）、`itunes.apple.com/search`（App Store 官方应用图标搜索）、`api.iconify.design`（矢量系统图标检索） |
| **内置静态资产** | 15 大类共 **606 张插画级 PNG 图标**（`appliances`, `art`, `basic`, `clothing`, `cosmetic`, `dianqi`, `digital`, `furniture`, `instruments`, `jewelry`, `kitchen`, `sports`, `tools`, `toys`, `traffic`）及 918 行离线《使用说明》 |

---

## 二、 核心模块拓扑图

```mermaid
flowchart TD
    Root["Ai 记 (Aiji) 网页工作台"] --> Home["1. 资产与订阅中心 (首页双引擎)"]
    Root --> Flow["2. 生活流与快速记录 (+)"]
    Root --> Report["3. 报表与 AI 深度复盘"]
    Root --> Studio["4. 视觉工作坊 (识图/抠图/小票/置物墙)"]
    Root --> System["5. 系统设置与数据安全"]

    Home --> Goods["物品资产库 (5种视图 + 多维筛选排序)"]
    Home --> Subs["周期订阅 & 永久买断 (多币种账单 + 订阅日历)"]

    Flow --> Ledger["价值账本 (支出: 归/需/否/待 · 收入: 核/睡/幸/待)"]
    Flow --> CoolSeed["种草清单 & 购物冷静池 (倒计时灵魂拷问 + 拔草省钱统计)"]
    Flow --> TimeSlice["时间切片 (归:投资 / 需:生存 / 否:消耗)"]
    Flow --> MoodLog["情绪记录 (归入心底 vs 粉碎烦恼模糊遮罩)"]

    Report --> Overview["概览 + 11项 AI 消费灵魂画像"]
    Report --> AssetRep["资产报表 (12个月净值趋势/分类占比/摊销与次均排行/过保预警)"]
    Report --> LedgerRep["账本报表 (收支环比/价值健康度/收入稳健度/大额Top)"]
    Report --> AIChat["与 AI 对话复盘 (8类数据源勾选/最多100条/隐私脱敏预览)"]

    Studio --> OCR["订单截图批量识图入库"]
    Studio --> ImgEdit["图片裁剪/滤镜/智能主体抠图"]
    Studio --> Wall["置物墙展览画布 (自由拖拽/缩放/旋转/多背景导出)"]
    Studio --> ShareCard["分享卡片 & 分类收藏长小票生成器"]

    System --> Reminder["统一提醒管理 (质保到期/订阅续费/试用结束)"]
    System --> Currency["多币种固定汇率 & 核算口径 (折旧/退役计入)"]
    System --> Backup["数据备份恢复 (.aiji / .guifou 文件 & 同步码)"]
```

---

## 三、 逆向还原的 13 张 SQLite 数据表结构

1. **`t_goods`（物品资产主表）**：`id`, `name`, `price`, `purchase_date` (`YYYY-MM-DD`), `daily_avg_price`（自定义日均价）, `retirement_date`（退役日期）, `resale_price`（二手出售价）, `icon_name`, `category_id`, `remarks`, `delete_date`, `currency`（默认 `CNY`）, `exchange_rate_to_cny`（锁定汇率）, `expected_retirement_date`（目标到期日）, `favorite`（收藏）, `incomes`（JSON 收益项数组）, `surcharges`（JSON 附加费数组）, `payback_target_daily`（目标日均价）, `sort_order`, `tags`（JSON 标签）, `use`（累计使用次数）, `use_total`（限次卡总次数）, `warranty_date`（质保/保质到期日）。
2. **`t_goods_usage`（物品使用明细与审计表）**：`id`, `goods_id`, `delta`（单次增减量）, `occurred_at`（支持补录历史时间及事后改时间）, `created_at`, `undone_at`（**撤销痕迹**：抵消计数但保留历史展示，禁止二次撤销）, `archived`。
3. **`t_category`（物品分类表）**：`id`, `title`, `sort_order`, `status`, `icon_name`（默认含交通、数码、家具、电器等，支持拖拽排序与增删改）。
4. **`t_subscription`（订阅与买断主表）**：`id`, `name`, `icon_name`, `billing_amount`, `currency`, `cycle_unit`（`day`/`week`/`month`/`year`/`lifetime` 永久买断）, `cycle_count`（每隔 N 周期）, `start_date`, `trial_end_date`, `next_billing_date`, `auto_renew`, `status`（`active`/`paused`/`cancelled`）, `initial_total`（历史初始累计，支持自动估算与手动校准锁定）, `initial_total_date`, `category`, `remarks`, `delete_date`。
5. **`t_subscription_category`（独立订阅分类表）**：默认内置 11 类：`AI 服务`、`办公效率`、`开发工具`、`影音娱乐`、`音乐音频`、`云存储`、`云服务`、`学习教育`、`健康运动`、`生活会员`、`其他`。
6. **`t_subscription_payment`（订阅逐笔账单与退款表）**：`subscription_id`, `billing_date`, `amount`, `currency`, `type`（`charge` 扣费 / `refund` 退款）, `payment_status`（`paid` 已支付 / `pending` 待确认 / `skipped` 已跳过 / `failed` 扣费失败）, `source`（`automatic`/`manual`）, `occurrence_key`, `remarks`。
7. **`t_subscription_price_history`（订阅涨价/调价历史表）**：修改每期金额时自动记录 `amount`, `currency`, `effective_date`，不篡改旧账单。
8. **`t_reminder_rule`（统一提醒规则表）**：关联 `source_type`（`goods`/`subscription`）与 `event_type`（质保到期/订阅续费/试用结束），支持全局总开关、`days_before`、`reminder_time`、一键重新同步与清理失效规则。
9. **`t_value_record`（价值账本表）**：`amount`, `bill_type`（`支出` / `收入`）, `type`（支出四象限：**归 `gui` 值得投资 / 需 `xu` 生存必须 / 否 `fou` 冲动浪费 / 待 `later` 稍后复盘**；收入四象限：**核 `core` 劳动护城河 / 睡 `sleep` 被动复利 / 幸 `luck` 意外之喜 / 待 `later` 暂不定义**）, `category`, `tags`, `note`, `image_path`, `created_at`。
10. **`t_mood_logs`（情绪记录表）**：`emoji`, `content`, `created_at`, `type`（`keep` ❤️ 归入心底：完整展示；`shred` ⚡️ 粉碎烦恼：时间线高斯模糊隐藏具体文字，支持彻底抹除）, `is_shredded`。
11. **`t_time_slices`（时间切片表）**：`duration_minutes`, `created_at`, `category_type`（`gui` 滋养身心 / `xu` 维持生存 / `fou` 无意识消耗）, `tags`, `note`。
12. **`t_seed_items`（种草清单与购物冷静池合并表）**：`title`, `price`, `image_path`, `item_url`, `channel`, `reason_tags`（心动理由：颜值高/刚需/等降价/礼物等）, `duration_hours`（冷静时长：3h/24h/72h 等）, `trigger_reason`（冲动来源：限时打折/压力发泄/深夜上头/纯属跟风/凑单满减/炫耀）, `cooling_at`, `status`（`active` 种草中 / `cooling` 冷静中 / `purchased` 已买并支持一键**同步到物品资产** / `rejected` 彻底拔草省钱）, `finalized_at`, `note`。
13. **`t_money_settings` & `t_exchange_rate`（基础货币与汇率快照表）**：单件物品锁定原币与录入汇率，全局汇总按基础货币换算；订阅则严格按原币分币种展示，绝不混加。

---

## 四、 核心核算与摊销算法还原

- **单件物品净成本（原币）**：
  $$\text{NetCost}_{\text{base}} = \text{PurchasePrice} + \sum \text{Surcharges} - \sum \text{Incomes}$$
  若全局开启「**以折旧价计算**」且已填写二手出售价 $\text{ResalePrice}$，则参与展示与日均摊销的折旧净成本为 $\text{NetCost}_{\text{dep}} = \text{NetCost}_{\text{base}} - \text{ResalePrice}$。
- **陪伴天数与日均成本**：
  - 服役中物品：$\text{Days} = \max(1, \lfloor(\text{Today} - \text{PurchaseDate}) / 86400\text{s}\rfloor + 1)$（退役物品截至 `retirement_date`）。
  - 展示日均优先级：`自定义日均价` > `目标到期日预计周期摊销` > `自动日均 (成本 ÷ 陪伴天数)`。
- **目标日均价（回本进度环）**：
  - 严格基于未扣折旧的 $\text{NetCost}_{\text{base}}$ 与实际日历天数计算，不受自定义日均或未来目标到期日干扰：
  $$\text{TargetDays} = \lceil \text{NetCost}_{\text{base}} / \text{TargetDaily} \rceil, \quad \text{Progress} = \min\left(100\%, \frac{\text{Days}}{\text{TargetDays}}\right)$$
- **次均成本**：
  - 普通计数模式：$\text{NetCost} \div \max(1, \text{UsedCount})$。
  - 限次/次卡模式（开启 `use_total`）：固定按 $\text{NetCost} \div \text{TotalCount}$ 核算，并实时展示剩余可用次数 $\max(0, \text{TotalCount} - \text{UsedCount})$。
- **订阅累计与预算预测**：
  - 累计花费 = `initial_total`（历史校准值）+ $\sum \text{PaidCharges} - \sum \text{PaidRefunds}$（`pending`/`skipped`/`failed` 不计入已花金额）。
  - 永久买断（`lifetime`）仅计入一次累计花费，**不参与**预计月均、预计年化与未来 30 天续费预测。
