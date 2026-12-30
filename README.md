# Ai 记 (Aiji)

> **心中有数，岁月有记。**  
> 基于 **Go + SQLite / PostgreSQL 双引擎 + 多端增量同步 REST API + React 18** 构建的自托管全栈个人资产日均摊销、财富与信用贷款账户、多币种订阅日历、价值账本、购物冷静池、置物墙展览与 AI 深度复盘工作台（原生适配桌面端与手机移动端）。

---

## 🏗️ 全栈系统架构（v2.2 财富账户与还款自动同步版）

- **单二进制极简自托管 (`Go` + `go:embed`)**：生产环境下，前端 React 静态资源与 606 枚内置插画图标直接编译进单个 `CGO_ENABLED=0` 纯静态 Go 可执行文件（约 21MB），空闲内存占用仅 **~18MB**。
- **桌面与手机端双态响应式界面**：桌面端采用高密度侧边导航栏与双栏工作台；手机端自动切换为顶部抽屉菜单、底部安全区固定导航栏、触控横向滑动分段栏、防误缩放表单与底部抽屉弹窗（Bottom Sheet）。
- **SQLite / PostgreSQL 双数据库引擎**：
  - **SQLite (WAL 模式，默认)**：开箱即用，单文件零外部依赖，适合个人/家庭 NAS、1Panel 与轻量云服务器。
  - **PostgreSQL 引擎 (`pgx`)**：配置 `DB_DRIVER=postgres` 与 `DATABASE_URL` 即可无缝切换至高并发 PostgreSQL 实例，支撑 Web、微信小程序与移动客户端多用户在线同步。
- **多端增量同步协议 (`Delta Sync` · Web / 微信小程序 / 移动客户端)**：
  - 17 张核心业务表全部内置 `(user_id, id)` 复合隔离主键、`sync_id` UUID、`updated_at` 毫秒级游标、`deleted_at` 软删除墓碑与 `version` 乐观版本号，彻底告别整包覆盖导致的双端数据冲突。
- **媒体与业务数据解耦**：抠图与上传图片经 `SHA-256` 哈希去重存储于 `/data/uploads`，数据库与同步载荷仅传输轻量 URL。

---

## ✨ 核心业务模块

1. **物品资产库与摊销引擎**：净成本/二手折旧/退役核算、目标日均回本进度、自定义日均、目标到期日、附加费与收益项、使用次数与限次卡打卡（支持补录、改时间、**撤销留痕**与删除）、12 币种锁定汇率与实时汇率同步、5 种浏览视图。
2. **财富账户（理财、信用账户与待还贷款）**：汇总个人真实总净值（理财市值 + 器物净值 − 待还负债），追踪理财收益率、信用卡额度占用率与账单还款日、贷款等额本息/等额本金月供进度；**打卡还款自动生成只读锁定的「还贷与信用还款」支出流水（支持一键撤销回滚）**。
3. **独立置物墙展览馆**：支持鼠标与手机触屏自由拖拽位置、无级缩放与旋转、置于顶层、6 种展墙背景、一键导出纯净高清海报 PNG。
4. **周期订阅、永久买断与订阅日历**：分币种独立统计、历史初始累计估算与锁定校准、逐笔账单核对与退款、价格变动历史及月度续费日历。
5. **生活流工作台与日常/还贷双口径筛选**：双四象限价值账本（支出 `值·长期投资 / 需·日常刚需 / 耗·冲动消耗 / 待·待定复盘` + 系统只读自动同步类目 `🔒 还贷与信用还款`，时间筛选旁支持一键切换 `日常支出(不含还贷) / 全部支出(含还贷) / 仅看还贷`；收入 `主·核心主业 / 复·被动复利 / 偶·偶然所得 / 待·暂不归类`）、种草清单与购物冷静池、时间切片与投资率、情绪树洞（`珍藏心底` vs `粉碎封存` 高斯模糊遮罩）。
6. **视觉与 AI 深度复盘工作坊**：606 枚内置插画 + App Store / Iconify 图标搜索 + 本地裁剪滤镜与端侧 Canvas 智能抠图、Tesseract.js 订单截图批量 OCR 识图入库、分享卡片与分类收藏长小票、11 项 AI 量化消费洞察实验室、12 个月净值与分类环形报表、9 类数据源脱敏 JSON 预览 AI 对话复盘。
7. **数据安全与多用户空间**：支持默认自托管公共空间与 JWT 独立账号注册登录（含微信小程序 `code2Session` 登录接口），支持导出/导入 `.aiji` 压缩备份包、`.json` 明文快照及云端同步码恢复。

---

## 🐳 Docker / 1Panel 一键自托管部署

### 方式一：Docker Compose 启动（推荐）

```bash
git clone https://github.com/Geophysicists/Aiji.git
cd Aiji
docker compose up -d --build
```

默认监听 `8090` 端口，数据与上传图片持久化在 `./data` 目录。在 1Panel / OpenResty / Nginx 中将域名反向代理至 `http://127.0.0.1:8090` 即可。

### 环境变量说明

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `8090` | HTTP 服务监听端口 |
| `DATA_DIR` | `/data` | 本地持久化目录（存放 SQLite 文件、JWT 密钥、一次性管理员初始化密钥 `.admin_setup_token` 与 `uploads/` 图片） |
| `DB_DRIVER` | `sqlite` | 数据库驱动：`sqlite` 或 `postgres` |
| `DATABASE_URL` | `/data/aiji.db` | SQLite 文件路径，或 PostgreSQL 连接串 `postgres://user:pass@host:5432/aiji?sslmode=disable` |
| `JWT_SECRET` | 自动生成并持久化 | 自定义 JWT 签名密钥 |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | 空（使用 `.admin_setup_token`） | 可选：首次启动自动初始化超级管理员；未设置时访问 `/admin` 输入 `/data/.admin_setup_token` 中的一次性密钥完成初始化 |
| `REQUIRE_AUTH` | `false` | 设为 `true`（或在 `/admin` 后台关闭公共体验空间）时强制登录后才可访问 |
| `WX_APPID` / `WX_SECRET` | 空 | 可选：微信小程序登录密钥（亦可在 `/admin` 后台动态配置） |

---

## 🛡️ 超级管理员后台 (`/admin`) 与安全机制

- **服务端数据库事务直存与 400ms 队列合并（零业务数据浏览器缓存）**：前端所有账本与资产记录全部直连 SQLite / PostgreSQL 服务端事务读写（核心业务 CRUD 0ms 立即落库，设置与置物墙滑块微调自动 400ms 合并落库），**不在浏览器 `localStorage` 中缓存任何业务数据**；内置 4 秒自动断线重连重试、顶部未入库强提醒横幅与关闭页面 `beforeunload` 拦截保护。
- **未登录只读保护与非管理员试用账号（`demo` / `demo123456`）**：未登录访客仅可只读浏览展示数据，任何编辑动作均由前后端双重拦截并提示注册个人账户或一键登录非管理员公开试用账号（`@demo`，普通用户权限，不可访问管理后台，不可篡改密码）。
- **独立管理后台 (`/admin`)**：严格通过服务端 `super_admin` 角色鉴权保护（普通用户与试用账号访问返回 `403`），支持全站运行与表容量监控、无引用孤立图片清理、试用账号与演示空间一键重置、用户增删改与重置密码/封禁、公开注册与公共空间开关、**自定义网站域名邮箱 / SMTP 发信配置**（支持自由配置自建邮局及 Resend `smtp.resend.com` 固定 `resend` 账号、SendGrid、Brevo、企业邮、QQ / 163 / Gmail / Outlook 预设，支持自定义发件人名称、`Reply-To` 回复邮箱与一键保存测试发信）及多端接入密钥管理。
- **邮箱验证码注册与找回密码**：支持注册 6 位邮箱验证码校验（60 秒冷却、10 分钟有效、防暴力枚举）与通过安全邮箱自助重置密码。
- **汇总金额隐私小眼睛**：各模块顶部净值、理财市值、负债、订阅与收支汇总卡片均支持一键隐藏/显示金额（掩码为 `¥ ****` 并跨刷新记忆状态）。

---

## 📱 多端增量同步 REST API 概览

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/v1/health` | 服务健康状态、版本号与服务端毫秒时间戳 |
| `POST /api/v1/auth/send-code` | 发送注册 / 找回密码 / 绑定邮箱 6 位验证码 |
| `POST /api/v1/auth/register` | 校验邮箱验证码并注册独立账号（签发 30 天 JWT） |
| `POST /api/v1/auth/login` | 用户名或绑定邮箱登录 |
| `POST /api/v1/auth/reset-password` | 通过邮箱验证码重置登录密码 |
| `POST /api/v1/auth/wechat` | 微信小程序 `wx.login()` `code` 换取 OpenID 并签发 JWT |
| `GET /api/v1/admin/*` | 超级管理员专属后台管理接口（用户管理、系统策略、SMTP 测试、存储清理） |
| `GET /api/v1/bootstrap` | 拉取当前账号全量初始化快照 |
| `GET /api/v1/sync/pull?since=<ms>` | **增量拉取**：返回 `updated_at > since` 的变更记录与 `deletions` 软删除墓碑列表 |
| `POST /api/v1/sync/push` | **增量推送**：单事务原子 Upsert 任意变更表记录及删除墓碑 |
| `PUT /api/v1/bundle` | 全量快照覆盖恢复（用于 `.aiji` / `.json` 备份导入） |
| `POST /api/v1/media/upload` | 图片上传（支持 `multipart/form-data` 与 Base64 `dataUrl`，按 SHA-256 自动去重） |
| `POST /api/v1/sync-codes` & `GET /api/v1/sync-codes/{code}` | 跨设备云端同步码创建与拉取 |
| `GET /api/v1/reminders/due` | 查询当前处于提醒窗口期内的质保到期、还款日、续费与试用结束事项 |

---

## 💻 本地源码开发与编译

```bash
# 1. 构建前端静态资源到 ./dist
npm install
npm run build

# 2. 编译内嵌前端的单文件 Go 服务端
CGO_ENABLED=0 go build -ldflags="-s -w" -o aiji-server .

# 3. 启动全栈服务 (http://localhost:8090)
./aiji-server
```

---

## 📄 开源许可与架构文档

本项目遵循仓库根目录下的 [LICENSE](./LICENSE) 协议开源。系统架构与多端同步协议说明详见 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)。