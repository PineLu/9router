# 9Router Fork 同步与开发指南

> 本文档记录如何从上游仓库同步更新到 fork 仓库，如何合并上游更新到本地开发分支，
> 以及当前开发分支的功能说明和运行方式。

---

## 目录

1. [仓库关系](#1-仓库关系)
2. [同步上游仓库到 Fork](#2-同步上游仓库到-fork)
3. [合并上游更新到开发分支](#3-合并上游更新到开发分支)
4. [修复合并冲突](#4-修复合并冲突)
5. [构建与运行](#5-构建与运行)
6. [当前开发分支功能说明](#6-当前开发分支功能说明)
7. [常用命令速查](#7-常用命令速查)

---

## 1. 仓库关系

```
上游仓库 (upstream)      你的 Fork (origin)         本地开发分支
decolua/9router    →    PineLu/9router      →    feat/combo-health-fallback
     ↑                       ↑                        ↑
   官方代码              同步后的 fork           魔改 + 合并上游
```

**远程仓库配置：**

```bash
origin    git@github.com:PineLu/9router.git      # 你的 fork
upstream  git@github.com:decolua/9router.git     # 上游官方
```

**本地路径：** `~/tujia_workspace/9router`

**分支说明：**

| 分支 | 用途 |
|---|---|
| `master` | 跟踪上游，保持干净（2026-12-02 同步目标 `5ae63d22` / v0.5.123；根应用版本与 CLI 版本独立） |
| `feat/combo-health-fallback` | 开发分支，所有魔改都在这里（领先提交数用 `git rev-list --count master..feat/combo-health-fallback` 动态查询） |

> ⚠️ **开发分支不合并回 master**（自用分支，见 §6 说明）。

### 1.1 分支职责与发布原则

固定约定：

```text
master
= 纯上游跟踪分支
= 只用于同步 / baseline 对比
= 不用于发布当前自定义版本

sync-upstream-*
= 临时上游同步与冲突验证分支
= 通过回归后合入 feat/combo-health-fallback
= 不作为正式发布分支

feat/combo-health-fallback
= 当前自定义生产 / 自用发布分支
= 所有已验收的 fork 定制和上游同步最终都落在这里
= 构建、部署、发布必须从此分支执行
```

发布前必须先确认：

```bash
cd ~/tujia_workspace/9router
git fetch origin
git checkout feat/combo-health-fallback
git pull --ff-only origin feat/combo-health-fallback

git status
git rev-parse HEAD
git rev-parse origin/feat/combo-health-fallback
```

要求：

- 工作区 clean。
- 本地 HEAD 与 `origin/feat/combo-health-fallback` 一致。
- 不从 `master` 发布自定义版本，否则会丢失 fork 定制。
- 不从 `sync-upstream-*` 发布；该类分支只用于同步验证。
- 上游同步必须先在临时 sync 分支完成冲突处理、定向测试、full-unit baseline 差集、build 和 deploy smoke，全部通过后再合回正式发布分支。

**2026-09-23 当前正式发布基线：**

```text
feat/combo-health-fallback
d855b86c0a2556a08bee692235f1429d9856b595
```

该基线包含 upstream v0.5.86、所有现有 fork 定制、CodeBuddy `403/code=11140` request-safety 分类修复、Combo Fallback strategy 修复。后续若仅有文档提交，分支 HEAD 可以高于此 SHA；构建发布时仍以远端 `feat/combo-health-fallback` 最新已验收 HEAD 为准。

后续发布依然：

```bash
git checkout feat/combo-health-fallback
git pull --ff-only origin feat/combo-health-fallback
./9r-deploy.sh
```


---

## 2. 同步上游仓库到 Fork

### 2.1 添加 upstream 远程仓库（首次）

```bash
cd ~/tujia_workspace/9router
git remote add upstream git@github.com:decolua/9router.git
```

> 检查是否已配置：`git remote -v`

### 2.2 拉取上游最新代码

```bash
# 拉取上游所有分支和标签
git fetch upstream

# 切到 master 分支并合并上游
git checkout master
git merge upstream/master
```

### 2.3 推送到你的 Fork

```bash
git push origin master
```

> **注意：** 每次上游有更新时，重复以上步骤即可。

---

## 3. 合并上游更新到开发分支

### 3.1 切到开发分支

```bash
git checkout feat/combo-health-fallback
```

### 3.2 合并上游 master

```bash
git merge upstream/master
```

如果出现冲突，需要手动解决（见第 4 节）。

> **建议**：上游更新频繁时，可先建一个临时同步分支（如 `sync-upstream-0922-v0.5.85`）合并上游，
> 解决完冲突再合入开发分支，避免直接污染开发分支历史。

### 3.3 推送到 Fork

```bash
git push origin feat/combo-health-fallback
```

### 3.4 合并后必须验证

```bash
cd ~/tujia_workspace/9router
./9r-deploy.sh          # 构建 + 重启 + 5 项验证
```

**关键回归点**（上游合并最容易冲掉的自定义改动）：

| 改动 | 文件 | 验证方式 |
|---|---|---|
| SQLite PRAGMA（DELETE 模式） | `src/lib/db/schema.js` | 部署后 `PRAGMA journal_mode` 应为 `delete` |
| combo 失败记忆 | `open-sse/services/combo.js` | 看日志有无 `skipping cooling models` |
| comboName/requestedModel 字段 | schema.js + 4 个 handler + 2 个 repo | 查库 `SELECT comboName FROM requestDetails` |
| 仪表盘 Combo 列/筛选 | `RequestDetailsTab.js` 等 | 打开 `/dashboard/usage` 看列是否还在 |

---

## 4. 修复合并冲突

### 4.1 历史冲突记录

**2026-09-16 同步（`v0.5.75` → 上游 master `17c4cc76`）**

上游新增（可能与本 fork 冲突）：
- `feat(claude-code): drive auto-compact window, add a 1M-context toggle`
- `feat(xiaomi-mimo): merge MiMo Desktop support into xiaomi-mimo as dual auth`

> 本次同步的冲突与解决方式在此记录（尚未执行同步，待补充）。

### 4.1.1 2026-09-22 同步记录（v0.5.81 → v0.5.85）

- 上游：`a8c9d380` → `21583c03`
- 新增：37 commits / 135 files
- 临时分支：`sync-upstream-0922-v0.5.85`
- 核心双父 merge：`844ab841`
- 同步后修复：`0674530d`（恢复 `sseToJsonHandler.js` 的 content-filter import）
- 与 fork 自定义改动重叠：8 files
- 重点融合：
  - `chatCore.js` / `nonStreamingHandler.js` / `sseToJsonHandler.js`：保留 `comboName/requestedModel`、refusal 语义，同时接入 OpenCode fingerprint、Qoder status 等上游改动
  - `combos/page.js`：保留 cooling banner，同时接入 presets / bulk / capability 聚合
  - `usageRepo.js` / `UsageStats.js` / `OverviewCards.js`：保留 attribution/Health，同时接入 All Time、Requests、provider/model breakdown 和 2-day lastUsed 优化
- 验证结果：
  - v0.5.85 upstream-targeted：216 passed / 0 failed
  - fork core：79 passed / 0 failed
  - DB reliability：5/5 PASS
  - merged-file focused：91 passed / 0 failed
  - full unit：sync 78 failed vs master 79 failed
  - NEW REGRESSIONS = 0；FIXED = 1
  - build EXIT=0；`9r-deploy.sh` syntax PASS
  - 部署后 DB：`quick_check=ok` / `journal_mode=delete` / `backupSchemaVersion=2`
  - deployment smoke PASS
- CodeBuddy `403 / code=11140 / modelLock 120s` 在同步完成后作为独立补丁修复；最终已验收代码基线为 `c2e20624`：safety 403 不再 token refresh、不写 `modelLock_*`、不进 combo cooling；普通权限类 403 仍保持 120s 锁定语义。

### 4.1.2 2026-09-23 同步记录（v0.5.85 → v0.5.86）

- 上游：`21583c03` (v0.5.85) → `39e36d3d` (v0.5.86)
- 规模：4 commits / 23 changed files
- 验证分支：`sync-upstream-0923-v0.5.86`（保留作审计历史，不删除，不作为发布分支）
- 正式发布分支仍为 `feat/combo-health-fallback`
- 真实双父 merge（非 squash、非 force push）：
  - merge commit：`d855b86c0a2556a08bee692235f1429d9856b595`（`merge: sync upstream v0.5.86 into combo branch`）
  - parent 1：`8e9b785287af56375d947e1ba6e7a7e10479dcff`（已验收 fork feature）
  - parent 2：`39e36d3d0c849e0e01dfeacddf111edf892448fc`（upstream v0.5.86）
- 本次上游主要内容：
  - Xiaomi MiMo：server-assisted desktop login、headless / Docker login、cn / sgp / ams / ru / in account clusters、`mimo-v2.6-pro` / `mimo-v2.6-flash` / `mimo-v2.6-pro-ultraspeed`、account-service / Cloud API dual route
  - Claude：`claude-opus-5-5`
  - Proxy Pools：修复 Headers 对象展开导致 Authorization / Content-Type 等 header 丢失
  - i18n：React characterData mutation translation
  - MiMo login security：session 仅 httpOnly cookie、proxy branch 要求 dashboard auth、不转发 Authorization / Proxy-Authorization
- 与 fork 自定义内容唯一 overlap：`src/dashboardGuard.js`
  - 保留 fork：`/api/usage/request-details/` 继续位于 `ALWAYS_PROTECTED`
  - 合入 upstream：`export { isAuthenticated };`，供 `src/proxy.js` 的 Xiaomi MiMo login proxy 复用 dashboard authentication
  - 两者语义兼容，无功能取舍
- 未受影响的 fork 核心（v0.5.86 未覆盖/破坏）：
  - Combo strategy resolver（`src/shared/utils/comboStrategy.js` 保留，`src/sse/handlers/chat.js` 继续使用 `resolveComboStrategy()`）
  - Combo health fallback
  - CodeBuddy 11140 request-scoped safety（safety 403 不写 modelLock、不进 combo cooling、不 token refresh；普通 403 仍 fallback / 120s lock）
  - SQLite DELETE/FULL/mmap_size=0、`backupSchemaVersion=2`
  - requestDetails reliability、usage custom fields、`9r-deploy.sh`
  - Fallback live smoke 已在上一轮验证：每个新请求从 model-1 开始、model-1 失败才切 model-2、下一次请求重新从 model-1 开始、health cooling 与 strategy rotation 已区分
- 验证结果（Tested SHA：`d855b86c0a2556a08bee692235f1429d9856b595`）：
  - v0.5.86 MiMo targeted：2 files passed / 16 passed / 0 failed
  - fork core regression：8 files passed / 58 passed / 0 failed
  - DB reliability：5/5 PASS（每轮 14 passed）
  - 附加 DB 测试 4 个失败均为 v0.5.85 已知 baseline（db-concurrent：100 parallel count loss、daily summary；request-details-tab：oversized truncated、getDistinctProviders anthropic），不是 v0.5.86 新 regression
  - `npm run build` EXIT=0；`bash -n 9r-deploy.sh` EXIT=0
  - full unit：sync 29 failed files / 222 passed / 3 skipped（80 failed tests / 2234 passed / 24 skipped）；master v0.5.86 baseline 29 failed files / 217 passed / 3 skipped（81 failed / 2181 passed / 24 skipped）
  - NEW REGRESSIONS = 0；FIXED = 1（db-concurrent mixed concurrent）
  - 结论：v0.5.86 sync validation = PASS（full-unit 有历史 baseline failure，非 100% 无失败）
  - 本轮没有实际部署

### 4.1.3 2026-10-02 同步记录（v0.5.91 → v0.5.95）

- 上游：`f01fb909` (v0.5.91) → `a99cf572` (v0.5.95)，41 commits / 137 changed files。
- 验证分支：`sync-upstream-1002-v0.5.95`。
- tested code merge：`efe37df7136c7328a722c26735922c182e5f861f`，双父分别为 `0a5025a6` + `a99cf572`。
- 实际冲突 4 个：`open-sse/handlers/chatCore.js`、`open-sse/services/accountFallback.js`、`src/sse/handlers/chat.js`、`src/sse/services/auth.js`。
- 冲突融合原则：保留 fork 的 Combo resolver / CodeBuddy 11140 / retry-window，同时吸收 upstream 的 `requestedModel`、`providerOverrides`、provider-scoped fallback。
- 独立 Codex review 额外修复 2 个 upstream 风险：
  1. bare GPT 路由改为按 Codex registry 精确 model id 判断，避免 OpenAI-only `gpt-5.4*` 误走 Codex；
  2. TLS 证书失败默认不再 insecure retry，只有显式 `STRICT_SSL=false/0` 才允许。
- 验证：核心/新增高风险定向回归通过；最终路由/TLS/strict-proxy 4 files / 34 tests PASS；`npm run build` PASS；`bash -n 9r-deploy.sh` PASS。
- 已知 upstream baseline：`codex-gpt6-lite` 的 contextWindow 旧断言（272000 vs 1050000）；Provider baseline 的 Codex CLI header 版本滞后；另有 Provider Header UI 对 TinyFish search/fetch 不生效的 upstream P2。
- `feat/combo-health-fallback` 已于 2026-10-02 fast-forward 到 `efe37df7`；同日完成宿主机最终部署，`9r-deploy.sh` exit 0，launchd / 宿主机 `/v1/models` / new-api 跨容器访问 / SQLite `journal_mode=delete` / 运行日志检查全部通过。

### 4.1.4 2026-10-09 同步记录（v0.5.95 → v0.5.99）

- 上游：`a99cf572` → `ce4460ef79382bfddb4aa5fc0ff9f3cb0d5f95a8`（v0.5.99，2026-10-08），29 commits / 163 changed files；本次按确切 SHA 同步，未依赖尚未更新的 Git tag。
- 隔离验证：`sync-upstream-1009-v0.5.99`，使用独立 Git worktree，未修改生产 `.next` 或重启 launchd。
- **tested code merge**：`60a647f27e7f632dd6bdaa2eaf4a2080a3abacb0`，双父 `aa8ff01b` + `ce4460ef`；7 个双方修改文件，只有 `src/sse/handlers/chat.js` 出现 2 处实际文本冲突。
- 冲突融合：保留 fork 的 `resolveComboStrategy()` / Combo Health 和所有 provenance 字段，接入上游 `enforceKeyAccess()` / `filterAdapterModels()`，确保 API Key 白名单在模型/Combo 请求入口生效，并限制扩展的 capacity adapter 模型。
- **数据库门禁**：本 fork 和上游都已使用 `SCHEMA_VERSION=2`，但修改内容不同；合并后改为 `3`，保证已记录 v2 的数据库在增列 `apiKeys.accessRestricted/accessAllow` 前执行 schema 备份。保留 `DELETE/FULL/mmap_size=0`，新增 v2→v3 实际迁移/备份单测。
- 上游重点：Bedrock (含 AWS SSO)、Antigravity Gemini 3.8 与 Claude 5.5、Hermes 多 profile、API Key 访问隔离、MiniMax Code、Netlify Relay、Kimi Responses 等。
- 定向门禁：API Key/Combo/数据库迁移相关 4 files / **61 tests PASS**；原扩大高风险组合 58 files / 483 pass、4 fail，经对照其中 2 项为长期 Combo baseline，其余为 GLM 1M 与 Schema v3 的旧断言，均已修正。
- **full-unit 差集**：sync 67 failed files / 85 failed tests / 2980 passed / 24 pending；官方 v0.5.99 同机 baseline 69 failed files / 87 failed tests / 2921 passed / 24 pending。按失败用例标识对比 **NEW REGRESSIONS=0；FIXED=2**（GLM Combo context 断言、DB mixed concurrent）。
- `npm run build` PASS；独立进程 `127.0.0.1:23129` + 临时 DATA_DIR smoke PASS（`/v1/models` 814 项、SQLite `quick_check=ok`、`journal_mode=delete`、日志 `malformed=0`），进程和临时数据已清理。
- 独立 Codex **只读静态 review**：未发现本次融合新增的 P0/P1/P2；其 Vitest 尝试因只读沙箱禁止写入临时目录未执行，真实单测由 Runner 独立执行并完成差集比较。
- 已知 upstream baseline：Alias、Provider 快照仍滞后，官方同 SHA 验证同样失败（含 Codex CLI header、Kimi Responses、MiniMax Code）；OAuth URL PASS。不得把这些历史失败描述成全量绿灯。
- **同步 ≠ 部署**：正式分支推进后，运行服务仍使用 2026-10-02 部署的 v0.5.95 产物；仅在另行从 `feat/combo-health-fallback` 执行 `9r-deploy.sh` 并验证 5 项 live smoke 后才能标记 v0.5.99 已上线。

### 4.1.5 2026-10-09 v0.5.99 正式部署与数据安全验证

- **部署代码 SHA**：`feat/combo-health-fallback @ cc55371e`（在 `60a647f2` 合并基础上增加 `362119bb` 安全修复及 `cc55371e` UI 门禁测试）；使用**生产 Node 22.22.3** 执行 `9r-deploy.sh`，完整 npm install/build/launchd restart/smoke **exit 0**。
- **独立 Codex 复审**：发现上游 Netlify Relay 公开任意目标代理风险；本 fork 禁止新建 Netlify 部署（API 固定 HTTP 403，界面入口不可交互），保留其他 Relay 和已有代理池兼容；复审所提 P2 UI 测试覆盖已补，定向测试通过。
- **生产切换前异常**：旧服务实际 DB 是 `journal_mode=wal`，且存在正被旧进程使用的 `data.sqlite-wal`，不可只拷贝主 SQLite 文件。旧库 `quick_check=ok`，`backupSchemaVersion=2`。
- **独立安全备份**：采用 SQLite 在线 `.backup` 把主库与已提交 WAL 事务一致地复制到私有目录 `~/.9router-upgrade-backups/pre-v0599-20261009-110349/`；额外保存最新 `latest-pre-switch.sqlite`、认证/本地标识文件及旧构建 `previous-next/`（旧 `.next` 约 1.1GB）。备份库 `integrity_check=ok` 且可独立以 `DELETE` 模式打开；该私有目录不可自动清理，须保留作为回滚依据。备份含敏感认证材料，禁止上传或提交仓库。
- **真实旧库副本迁移演练**：隔离 worktree 中分别用 Node 25/`node:sqlite` 和生产同版 Node 22.22.3/`better-sqlite3` 启动 v0.5.99；均正常完成 `backupSchemaVersion 2→3` 备份、自动增列、`DELETE` 和 `integrity_check=ok`。原始配置和业务表计数未变化，历史用量 13552、请求明细 1000 条均保留。
- **生产 live smoke**：launchd 新 PID `11840` 正常，宿主机 `/v1/models` HTTP 200，new-api 容器可通过 `host.containers.internal:20128` 请求，`journal_mode=delete`，`quick_check=ok`，近 100 行日志 `malformed=0`；部署后额外 `integrity_check=ok`，`backupSchemaVersion=3`，API Key 的 2 个新权限列存在，`-wal/-shm` 文件均不存在。
- **生产全量记录数对比**：切换前最新快照、切换后均为 `apiKeys=3` / `combos=3` / `providerConnections=14` / `usageHistory=13552` / `requestDetails=1000`。新旧 `.next/BUILD_ID` 不同，确认正式服务运行新构建。未认证的 Netlify 部署入口 HTTP 401（网关登录保护），认证后后端仍固定 403。
- **结论**：v0.5.99 **已上线并完成真实库迁移验收**；本次未观察到数据损坏或记录丢失。数据库备份和旧版构建快照保留，不承诺任何软件升级绝对零风险。

### 4.1.6 2026-10-16 v0.5.104 同步准备与融合验证

- **上游版本**：`upstream/master @ 87a74e1b` / v0.5.104（2026-10-15），相对当前 v0.5.99 定制分支新增 **38 commits**；在独立分支 `sync-upstream-1016-v0.5.104` 执行 `--no-ff` 合并准备。
- **冲突**：仅 `open-sse/services/combo.js` 1 处文本冲突。融合时同时保留 fork 的 `comboHealthState`/cooling/请求级安全拒绝处理和上游新增的“HTTP 200 但 zero usable content 时继续 fallback”。由于 fork 会先过滤 cooling seat，最后节点判断必须使用 `attemptModels.length`，不能照搬 upstream 的 `rotatedModels.length`；已补回归测试锁定该场景。
- **Codex 路由**：v0.5.104 上游移除 `gpt-5.5`/`gpt-5.5-review`/对应 image 等退役模型。fork 继续采用“真实 Codex registry 精确白名单”路由裸 model id，而不是上游宽泛 `gpt-5.x/6.x` 正则；测试改为直接调用真实路由，确认退役 `gpt-5.5` 与非 Codex `gpt-5.4` 回 OpenAI，`gpt-5.6-*`、`gpt-6-astra`、daybreak/reserve、`codex-auto-review` 仍走 Codex OAuth。
- **安全/数据不变量**：`src/lib/db/schema.js` 仍为 `journal_mode=DELETE` + `synchronous=FULL` + `mmap_size=0`；默认 TLS 证书校验仍严格，仅显式 `STRICT_SSL=false/0` 才允许 insecure retry；Netlify Relay 新建入口仍被 fork 禁用。
- **定向门禁**：Combo health/fallback/strategy/content-filter/caps、Codex registry/auto-review、TLS、strictProxy/Cursor、Netlify Relay 共 **11 files / 96 tests PASS**。
- **full-unit 基线对照**：融合分支同机运行结果为 **36 failed files / 88 failed tests / 3630 passed**；纯 `upstream/master @ 87a74e1b` 同环境为 **37 failed files / 90 failed tests / 3570 passed**。两者均存在上游测试基线问题（含 translator/Windsurf/Kiro timeout 等），因此不得写成“全量绿灯”；本次高风险定向门禁无新增失败。
- **build**：`npm run build` PASS；随后使用临时 `DATA_DIR` 隔离真实运行库再次构建，**exit 0 且无 DB lock 警告**。第一次未隔离构建虽 exit 0，但读取了 `~/.9router/db/data.sqlite` 并出现 lock/备份警告，故不作为干净验收证据。
- **状态**：截至本节记录时仅完成同步分支融合与验证，**尚未合回 `feat/combo-health-fallback`，尚未部署 v0.5.104**。正式部署仍需从最终定制分支执行 `9r-deploy.sh` 并完成 live smoke/DB 校验。

### 4.1.7 2026-10-16 v0.5.104 正式部署与生产验收

- **部署代码**：`feat/combo-health-fallback @ cf284ff1b720c11ebb8b5ee25899d1cb8e33b8b8`；该提交已 fast-forward 到正式定制分支并 push 到 origin，完整包含 `upstream/master @ 87a74e1b` / v0.5.104。
- **升级前门禁**：生产 launchd 正常；SQLite `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`。使用 SQLite 在线 `.backup` 生成一致性备份，并保留认证/本机标识和上一版 `.next` 构建快照；备份库再次验证 `delete/ok/ok`。
- **部署**：执行 `./9r-deploy.sh`，完整 build → launchd restart → 5 项 smoke **exit 0**。新 launchd PID=`77979`；宿主机 `/v1/models` 正常；new-api 可通过 `host.containers.internal:20128` 跨容器访问；`journal_mode=delete`；近 100 行日志 `malformed=0`。
- **深校验**：`/api/version` 返回 `currentVersion=0.5.104`、`latestVersion=0.5.104`、`hasUpdate=false`；生产库 `quick_check=ok`、`integrity_check=ok`，且不存在 `data.sqlite-wal/-shm`。
- **数据对账**：升级前一致性备份与升级后生产库关键表计数完全一致：`apiKeys=3`、`combos=3`、`providerConnections=14`、`usageHistory=18391`、`requestDetails=1000`；`backupSchemaVersion=3`，`appVersion=0.5.104`。
- **结论**：v0.5.104 **已正式上线并通过生产验收**；未观察到关键表记录丢失、SQLite 完整性异常或 WAL 回退。升级前私有备份保留作为回滚依据。

### 4.1.8 2026-10-27 v0.5.111 隔离同步与融合验证

- **来源**：上游 `upstream/master @ 3a978a63` / v0.5.111（2026-10-26），相对上次已部署 v0.5.104 新增 56 commits、298 files；包含 v0.5.109 的 Combo Smart Router、SSE 空响应降级、Web Providers，以及 v0.5.111 的 Codex Image、OpenCode/TLS、Ollama、Kimi K3.1 Pro 等更新。
- **隔离**：在独立 Git worktree `sync-upstream-1027-v0.5.111` 内从 fork 正式基线 `94f67e98` 合并 `upstream/master`，依赖/Next 构建和测试均不复用或覆盖正式源码目录的 `.next`。整个准备阶段不重启线上服务。
- **冲突**：实际 7 个文件发生文本冲突：`chatCore.js`、`accountFallback.js`、`combo.js`、`proxyFetch.js`、`stream.js`、Combo dashboard、`combo-caps-resolver` 测试。融合时保留 fork 的 `comboName` 透传、失败记忆与 cooling、CodeBuddy 11140 免锁账号、TLS 默认证书验证；同时吸收上游 Smart Router、request-scoped 4xx、SSE peek 及自定义 RTK 提示词。JSON 和 SSE 的最后一个可用节点均使用 `attemptModels.length`，新增 SSE cooling 回归。
- **契约冲突修复**：上游 `checkFallbackError` 第 4 参数是 provider，fork 历史第 4 参数是 retryAfter；统一为 `(status, errorText, backoffLevel, provider, retryAfter)` 并调整 account/Combo 两处调用，保留上游 CodeBuddy Intl 11128 backoff 与 fork retry window。修正上游新测试对 `comboCtx` 第三参数、request-scoped 400、`requestScoped` 结果字段的过时断言。
- **定向门禁**：首轮 15 files / 190 tests PASS；后续 CodeBuddy/Combo/SSE/TLS 6 files / 117 tests PASS。覆盖 Smart Router、Combo health/cooling、请求级拒绝、流式空响应、TLS 默认严格与 Netlify 安全禁用等。
- **全量同环境基线**：融合分支第二轮 416 files、**4174 passed / 24 failed**；纯 upstream v0.5.111 为 410 files、**4120 passed / 30 failed**，按失败用例标识对比 **新增失败 0**。遗留失败含 golden headers 快照、测试环境依赖/外部 live 测试，不应描述成全量绿灯。测试自动写入的 snapshot 修改已撤销，不纳入 fork 提交。
- **build**：在 worktree 使用临时 `DATA_DIR` 完整 `npm run build` 两轮均 exit 0；静态页与 standalone 资产完成。生产数据不参与构建。
- **SQLite 与安全不变量**：`journal_mode=DELETE`、`synchronous=FULL`、`mmap_size=0` 未被覆盖；Netlify Relay 后端依旧固定 403；TLS insecure retry 仅显式 `STRICT_SSL=false/0` 且没有 `strictTls=true` 才触发。
- **状态**：本节记录为源码同步/集成验收，**不是生产部署记录**。线上 v0.5.104 仍需维持至另行备份并执行完整部署验证后，才能宣称 v0.5.111 已上线。

### 4.1.9 2026-10-27 v0.5.111 正式部署及生产验收

- **发布代码**：正式分支 `feat/combo-health-fallback @ db162e41`，其中上游双父融合提交为 `014840f1`（上游 v0.5.111 `3a978a63`）。部署前工作区 clean、已 push。
- **升级前数据库**：SQLite `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`；生产数据 `apiKeys=3`、`combos=3`、`providerConnections=14`、`usageHistory=19701`、`requestDetails=1000`。
- **私有备份**：`~/.9router-upgrade-backups/pre-v05111-20261027-131256/`。使用 SQLite 在线 `.backup` 生成一致性数据库快照，核验 `delete/ok/ok`；另保留 v0.5.104 完整 `.next` 构建（原 BUILD_ID 已对上）、launchd plist 和必要的本机认证标识。备份限制为用户私有权限；不得上传公开仓库，也不得在确认无需回滚前删除。
- **构建和部署**：在正式源目录 `npm install` 后以独立 `DATA_DIR=/tmp/9router-v05111-prod-build-20261027` 执行 `npm run build`，exit 0，含 Next.js 页面与 standalone 静态资产；构建不读取活跃 SQLite。随后执行 `./9r-deploy.sh --skip-build` 完成 launchd 重启及脚本内五项验证，**exit 0**。
- **生产 live smoke**：新 launchd PID `89189`；宿主机 `/v1/models` 返回合法模型列表，new-api 经 `host.containers.internal:20128` 跨容器请求通过；近 100 行日志 `malformed=0`。`/api/version` 报告 `currentVersion=latestVersion=0.5.111`、`hasUpdate=false`，构建 BUILD_ID 为 `KNQyRVXgjFt7I3EElG7Gs`。
- **数据安全深验**：升级后 SQLite `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`，无 `data.sqlite-wal/-shm`；`backupSchemaVersion=3`、`appVersion=0.5.111`。升级前在线备份与升级后生产库关键五表计数逐一一致：3/3/14/19701/1000，未见历史记录丢失或 WAL 模式回潮。
- **结论**：v0.5.111 **已正式上线，生产验收通过**。全量单测中与上游同环境基线比较仍存在既有失败（见 §4.1.8），不能据此承诺所有 Provider 场景均已完成真实流量回归。升级前私有备份保留以便回滚。

### 4.1.10 2026-10-30 v0.5.112 隔离同步及合并验收

- **来源与规模**：`upstream/master @ 1fe586bb` / v0.5.112（2026-10-28），相对线上 v0.5.111 上游增加 14 commits、48 files；Codex `gpt-6.1-terra`、CodeBuddy CN/Intl 官方插件请求头、MiniMax Code 桌面 Lease、新 Nace Drex、CommandCode CLI 1.88.0 header、非流式 SSE error status、Web Provider lazy runtime、Gemini/NVIDIA/DeepSeek 兼容修复等。
- **隔离方法**：从正式分支 `feat/combo-health-fallback @ d5d3c8a5` 创建独立 worktree `sync-upstream-1030-v0.5.112`，执行 `git merge --no-ff upstream/master`。本轮准备不在主目录执行 build/merge，不重启 launchd、不访问生产 DB。
- **冲突**：只有 `tests/unit/codebuddy-block-backoff.test.js` 1 个文件、2 处文本冲突，系同一测试的命名/断言位置不同；采用上游含完整解释的测试，不改变功能语义。`nonStreamingHandler.js` 自动保留 fork 的 `content_filter/refusal` 检测和 `comboName` 使用量记录，并合入上游非流式 SSE error status 透传；`dashboardGuard.js` 同时保留请求详情高敏感路径保护和 MiniMax Lease 路径限制。
- **定向门禁**：CodeBuddy（11128、11140、插件 header）、Codex registry/Terra、SSE error、Combo cooling/Smart Router、TLS、Dashboard Guard、Netlify、MiniMax Lease、Nace、Gemini schema 和 CommandCode headers：**21 files / 304 tests PASS**。
- **全量与纯上游基线**：同环境、同依赖、独立 `DATA_DIR` 下，融合分支 **423 files，4277 passed / 26 failed**；纯 upstream v0.5.112 **417 files，4226 passed / 27 failed**。按失败用例标识比较新增失败 **0**。仍有原本存在的失败，不能声称全量绿灯；自动生成的 golden snapshot 已撤销，不作为正式改动。
- **构建**：隔离 worktree `DATA_DIR=/tmp/9router-v05112-build-data npm run build` **exit 0**，Next.js/standalone 正常，未触碰正式服务源目录的 `.next`。
- **不变量**：`src/lib/db/schema.js` 仍为 `journal_mode=DELETE`、`synchronous=FULL`、`mmap_size=0`；Netlify Relay 新建端点仍固定 403；TLS 默认证书验证及 Combo health/cooling 逻辑未被本轮上游改动覆盖。
- **Git 收尾**：标准双父 merge commit `6414940e`（父提交：fork `d5d3c8a5`、upstream `1fe586bb`），已 fast-forward 合入 `feat/combo-health-fallback` 并 push 到 `origin`，同步审计 worktree/branch 保留。
- **状态**：v0.5.112 **源码已同步并推送，但尚未部署**；线上仍是 v0.5.111。正式部署需另行备份当前 SQLite 与旧 `.next`，执行部署脚本与生产 smoke/数据对账。

### 4.1.11 2026-10-30 v0.5.112 正式部署和生产验收

- **发布源码**：`feat/combo-health-fallback @ 58b5b51d`，包含双父融合提交 `6414940e` 和上游 `1fe586bb`；部署前 Git clean、与 origin 一致。与 §4.1.10 的源码合并验证区分，本节是正式上线记录。
- **预检**：线上 v0.5.111，launchd 正常；生产 SQLite `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`。当时关键表：`apiKeys=3`、`combos=3`、`providerConnections=13`、`usageHistory=19705`、`requestDetails=1000`。其中 providerConnections 比 10 月 27 日的 14 条少一条，是本次升级前即存在的状态，不能归因于 v0.5.112。
- **备份**：`~/.9router-upgrade-backups/pre-v05112-20261030-134349/`。使用 SQLite 在线 `.backup` 制作一致性 DB 快照，备份库 `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`；另保留 v0.5.111 的完整 `.next` 构建（原 BUILD_ID `KNQyRVXgjFt7I3EElG7Gs`，已比对）、launchd plist、必要本地凭据与机器标识。目录为用户私有权限；不要公开、上传或提前删除。
- **构建与切换**：正式源码目录 `npm install` 完成；以独立 `DATA_DIR=/tmp/9router-v05112-prod-build-20261030` 执行 `npm run build` exit 0，隔离生产 SQLite。新 BUILD_ID `HQex9k3MIvAJKs8fmlS-A`。仅在备份/新构建/数据库检查门禁通过后，执行 `./9r-deploy.sh --skip-build` 重启 launchd，脚本 exit 0，新 PID `23853`。
- **真实请求验收**：宿主机 `/v1/models` 与 new-api 容器通过 `host.containers.internal:20128` 跨容器访问均 PASS；近 100 行日志 `malformed=0`；`/api/version` 返回 `currentVersion=latestVersion=0.5.112`、`hasUpdate=false`。
- **数据完整性与对账**：升级后的生产 SQLite `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`，无 `data.sqlite-wal/-shm`；`appVersion=0.5.112`、`backupSchemaVersion=3`。五张关键表与升级前在线备份完全一致：`3/3/13/19705/1000`。没有观察到数据丢失、SQLite 损坏或 WAL 回潮。
- **结论**：v0.5.112 **已正式部署并通过当前生产验收**。融合阶段全量测试存在与 upstream 同环境一致的既有失败（§4.1.10），不代表所有 Provider 端到端请求已全部实测。

### 4.1.12 2026-11-15 v0.5.119 上游同步与融合验证

- **上游来源**：`upstream/master @ 1855aa44473e88feac9d3f131b9c0c5fc9706b68`，Git tag `v0.5.119`（2026-11-11）；相对 v0.5.112 基线 `1fe586bb` 新增 68 commits、193 files。覆盖 Claude Fable 5.2/Haiku 5.5 OAuth 实时目录、Gemini 4 Carbon/Argon 配额、CommandCode CLI 1.88.5 自动导入、Synthetic、ClinePass、Codex Image 2.6、OpenCode 代理池透传/429 重试、MiniMax Lease 用量、SSE/Translator/DeepSeek/NVIDIA 兼容修复等。
- **版本管理**：按 `CLAUDE.md`，根应用与 CLI 独立版本。合并后根 `package.json=0.5.116`（上游未改），`cli/package.json=0.5.119`；不把 CLI tag 版本强行写入根应用。隔离运行时 `/api/version` 实测 `currentVersion=0.5.116`、npm latest `0.5.119`、`hasUpdate=true`。`cli:pack` 会在打包时同步 CLI 版本到 app package，本轮未运行 CLI pack，避免把打包副作用混入源码同步。
- **隔离与融合**：从正式分支 `feat/combo-health-fallback @ d5e8c1f4` 创建独立 worktree/分支 `sync-upstream-1115-v0.5.119`（`../.webcodex-worktrees/9router-sync-upstream-1115-v0.5.119`），merge commit `3220c0d9`，双父为 fork `d5e8c1f4` 与 upstream `1855aa44`。上游与 fork 共改 6 个文件；实际文本冲突 2 个文件、3 个 conflict blocks，均逐块人工语义合并。
- **冲突处理**：`open-sse/utils/proxyFetch.js` 采用上游 package-local `undici.fetch`、direct dispatcher、Happy Eyeballs 和 stale keep-alive fresh-socket retry；保留 fork TLS fail-closed 策略——只有 `STRICT_SSL=false/0` 显式 opt-in 且请求未设置 `strictTls` 才可 insecure fallback。`tests/unit/proxy-tls-fallback.test.js` 随 transport 改为 package-local undici 后同步改用 `vi.doMock("undici")`，3 项 TLS 策略测试通过。`RequestDetailsTab.js` 采用上游 `tokenDisplay.js`，移除重复 helper；保留 fork Combo 筛选/列、请求明细字段，并使用 `getOutputTokens` 兼容 Claude `output_tokens`。自动合并的 `accountFallback.js`、`stream.js`、`chatCore.js`、`proxy-pools/page.js` 均复核 fork 定制仍在。
- **定制与安全门禁**：SQLite `journal_mode=DELETE` / `synchronous=FULL` / `mmap_size=0` 保留；CodeBuddy `403/11140` request-scoped 与 Retry-After parser 保留；Combo health/cooling、`comboName/requestedModel` 持久化、content-filter/refusal 不重试逻辑保留；Netlify Relay 部署 API 仍固定 HTTP 403、UI 显示 disabled（已有 Netlify 禁用测试）；`src/dashboardGuard.js` 与 `custom-server.js` 未被上游覆盖。
- **定向回归**：17 个 Vitest 文件 **222 tests PASS**；NVIDIA Node test **6/6 PASS**；TLS fallback 独立 **3/3 PASS**。Vitest 使用仓库要求的 tests 独立包 Vitest 4.1.12；第一次误用 npx Vitest 5 的试跑不计入结果。全量测试自动生成的 fork Provider golden snapshot 已恢复，不作为本轮变更。非 UI 变更文件 targeted ESLint PASS。
- **全量回归与纯上游对照**：同机、同 Node `v22.22.3`、同依赖版本、独立 `DATA_DIR`。融合分支 **1438 suites / 4627 passed / 48 failed / 101 pending**；纯 upstream `1855aa44` **1417 suites / 4576 passed / 49 failed / 101 pending**。按 `relative test path + fullName` 比较 **NEW REGRESSIONS=0，FIXED=1**（`combo-credit-fallback.test.js` 的 400 Bad request 用例）；融合分支新增 50 tests，全部通过。UI 两个文件 ESLint 共 6 个既有错误（`set-state-in-effect` 4 个、`react/no-unescaped-entities` 2 个），纯 upstream 同样 6 个，不是本次引入。
- **构建**：Node `v22.22.3`、Next.js `16.4.6`，隔离 `DATA_DIR=/tmp/9router-v05119-prod-build-data` 执行 `npm run build` **exit 0**；BUILD_ID `w5LCJLUp1cIoDUQGtsgMF`，standalone server/static/public 资产齐全。
- **隔离运行 smoke**：临时 `DATA_DIR=/tmp/9router-v05119-runtime-smoke-data` 启动 standalone 于 `127.0.0.1:20129`；`/api/version` 返回 `0.5.116 / 0.5.119 / hasUpdate=true`，`/v1/models` HTTP 200、881 models，`/dashboard` 返回未登录预期 307 跳转；临时 SQLite `journal_mode=delete`、`synchronous=2(FULL)`、`mmap_size=0`、`quick_check=ok`。未访问或修改生产 SQLite、`.next`、launchd。
- **状态**：本节记录上游源码同步、融合、回归与隔离构建；生产部署及验收结果见 §4.1.13。

### 4.1.13 2026-11-15 v0.5.119 融合源码正式部署与生产验收

- **发布源码**：正式分支 `feat/combo-health-fallback @ 21224f2b9d16538450a025b9ff058f13e9416f73`，包含 upstream v0.5.119 双父融合提交 `3220c0d9`；部署前 Git 工作区 clean，HEAD 与 `origin/feat/combo-health-fallback` 一致。
- **依赖基线校正**：正式目录残留的被 `.gitignore` 忽略的 `package-lock.json` 将 Next.js 固定在 `16.4.3`，与本轮已验收 worktree 使用的 `16.4.6` 不一致。先将原 lockfile 备份到发布备份目录，再复制已验收 worktree 的 lockfile 并 `npm ci`；Node `v22.22.3`、npm `10.9.8`，Next.js `16.4.6`、React `19.2.4`、undici `7.30.2` 与测试构建依赖一致。lockfile 未纳入 Git，旧版与验证版均保存在私有备份中。
- **私有备份**：`~/.9router-upgrade-backups/pre-v05119-20261115-124204/`（目录权限 `700`，敏感文件 `600`，约 1.2GB）。使用 SQLite 在线 `.backup` 保存生产 `data.sqlite`，并核验备份库 `journal_mode=delete`、`quick_check=ok`、`integrity_check=ok`；保存旧 `.next`（BUILD_ID `HQex9k3MIvAJKs8fmlS-A`）、launchd plist、`jwt-secret`、`machine-id`、`auth/cli-secret`、原始及验证版 package-lock、发布 SHA、发布前 DB metadata 和表计数。禁止公开、上传或提前删除。
- **构建**：正式源码目录在 `DATA_DIR=/tmp/9router-v05119-prod-build-20261115-124204` 下执行 `npm run build`，exit 0；BUILD_ID `v2yjQC8rvn5__KId2hMYp`，standalone server/custom-server/static/public 资产齐全。随后使用 `./9r-deploy.sh --skip-build` 切换，避免部署脚本再次构建；脚本 **exit 0**。
- **进程及接口验收**：launchd `com.9router.local` 正常，PID `61759`，实际运行 `next-server (v16.4.6)`；`/api/health`、`/api/version`、`/v1/models` 均 HTTP 200；生产 `/v1/models` 返回 627 个当前可见模型；new-api 容器访问 `host.containers.internal:20128/v1/models` PASS；部署脚本近 100 行日志 `malformed=0`。未执行付费 Provider 生成请求。
- **版本元数据（部署时状态，后续已在 §4.1.14 修复）**：本次 upstream tag 为 CLI `0.5.119`，根 `package.json` 当时仍为 `0.5.116`。原因是生产部署直接执行 `npm run build`，绕过 `cli/scripts/build-cli.js` 内原有的版本同步步骤；应用 API 却将根应用版本与 npm `9router`（CLI 包）latest 比较，因此返回 `currentVersion=0.5.116`、`latestVersion=0.5.119`、`hasUpdate=true`；生产 `_meta.appVersion=0.5.116`。这不表示源码未部署，运行进程和 BUILD_ID 已确认切换到新构建。后续通过公共 prebuild 同步脚本统一版本。
- **数据库对账**：部署后生产 DB `journal_mode=delete`、`synchronous=2(FULL)`、`mmap_size=0`、`quick_check=ok`、`integrity_check=ok`；`backupSchemaVersion=3`、`appVersion=0.5.116`、`totalRequestsLifetime=21490`；无 `data.sqlite-wal/-shm`。与升级前 SQLite 在线备份逐表计数完全一致：`apiKeys=3`、`combos=3`、`providerConnections=14`、`usageHistory=19919`、`requestDetails=1000`、`proxyPools=1`、`providerNodes=3`、`usageDaily=41`。未观察到数据丢失、SQLite 损坏或 WAL 回潮。
- **非阻断日志观察**：新进程启动时远程 modelCatalog 同步有一次 `fetch failed`，本地目录仍可用且 `/v1/models` 正常返回；重启交接期间旧进程 Tailscale 启动日志出现 `/usr/local/bin/tailscaled ENOENT`，Apple Silicon Homebrew 二进制实际位于 `/opt/homebrew/bin/tailscaled`，该 Tailscale 路径问题不属于本次上游改动且未影响 9Router API，未在本次发布中修改。Tailscale Funnel 未作为本次发布验收项。
- **结论**：upstream v0.5.119 融合源码已在生产正式运行，部署脚本、宿主机 API、new-api 跨容器请求、SQLite 完整性和数据计数对账均 PASS。发布前备份保留用于回滚；本节不表示所有 Provider 端到端请求均已实测。

### 4.1.14 2026-11-15 修复版本更新检查与 Tailscale daemon 路径

- **版本边界**：根应用版本保持 0.5.116，CLI 包版本保持 0.5.119，二者独立。普通源码 npm run build 不改写任一 package version；仅 cli/scripts/build-cli.js 的既有 Step 0 在打包 CLI 时把根应用版本同步为 CLI 版本，保证 CLI 内嵌应用与 CLI 发布版本一致。
- **更新检查通道**：src/app/api/version/route.js 不再让源码部署拿根应用版本与 npm CLI latest 比较。普通源码构建默认不请求 npm，返回根应用 currentVersion、latestVersion=null、hasUpdate=false；CLI 打包通过 NEXT_PUBLIC_9ROUTER_DISTRIBUTION=cli 明确启用 npm latest 检查。这样保留 CLI 的升级提示，同时消除源码部署的跨产品版本误报。
- **跳过构建保护**：9r-deploy.sh --skip-build 在重启 launchd 前只检查根应用与 .next/standalone/package.json 版本一致，不要求 CLI package version 相同；缺少构建产物或版本不匹配时立即退出，不触碰线上进程。
- **Tailscale CLI 发现**：新增 `src/lib/tunnel/tailscale/binaryPaths.js`，统一按平台、架构、内置目录、CLI 同目录和 PATH 生成候选路径，并以可执行权限校验。Apple Silicon 优先 `/opt/homebrew/bin`，Intel Mac 优先 `/usr/local/bin`；Linux 覆盖常见系统目录与 PATH；Windows 原有安装路径保持兼容。
- **daemon 成对发现**：`getTailscaledBin()` 优先选择与当前 CLI 同目录的 `tailscaled`，再搜索内置目录、架构优先系统目录和 PATH。移除 macOS 固定 `/usr/local/bin/tailscaled`。启动 daemon 时监听 ChildProcess `error`，将 `ENOENT` 等启动失败转为可诊断错误；保留原有自定义 socket、stateDir、TUN/userspace 模式及认证状态。
- **提交**：Tailscale 修复 38dddf1b；版本通道修复 1a5a8192。两个提交均已 push 到 origin/feat/combo-health-fallback。
- **测试**：新增版本更新通道测试 4 项、Tailscale 二进制候选路径测试 5 项、当前 Apple Silicon 主机解析集成测试 1 项；共 **10/10 PASS**。修改文件 ESLint PASS、Node 语法检查 PASS、bash -n 9r-deploy.sh PASS、git diff --check PASS。
- **隔离构建及运行**：在独立 worktree /tmp/9router-v05119-fix-validation 构建，未覆盖生产 .next；Node v22.22.3、Next.js 16.4.6，源码构建保持根应用 0.5.116、CLI 0.5.119，npm run build exit 0，standalone package version 0.5.116。隔离服务 /api/version 返回 currentVersion=0.5.116、latestVersion=null、hasUpdate=false；/api/health HTTP 200，/dashboard 未登录预期 307。CLI distribution 的 npm 检查由显式构建标记启用。
- **本机 Tailscale 解析**：当前 Mac `arm64` 实际解析到 `/opt/homebrew/bin/tailscale` 与 `/opt/homebrew/bin/tailscaled`，二者均为 ARM64，版本 `1.104.7`。只做路径发现和 `tailscaled --version` 验证；未重启 daemon、未重置 socket/stateDir、未触碰 Tailscale 登录/Funnel 状态。
- **正式部署**：2026-11-15 13:31 使用完整流程 ./9r-deploy.sh，构建与部署脚本 exit 0；没有使用 --skip-build。新 BUILD_ID 为 3OZBXHGfH1VAUj_7Skzqy，根应用及 standalone package version 均为 0.5.116，CLI package 仍为 0.5.119。launchd PID 从 61759 更新为 38452。
- **本轮构建环境观察**：本次发布时脚本 PATH 先命中 Homebrew Node 25.8.1，而 launchd 运行时是 Node 22.22.3；构建静态页面时 DB driver 为 node:sqlite，日志显示读取了生产 ~/.9router/db/data.sqlite（脚本原先覆盖了外部 DATA_DIR）。发布前后 SQLite 完整性与 11 张表的记录数逐项一致，未观察到数据或 schema 变化；该构建隔离缺陷已在本节后续脚本修正中处理。
- **后续部署脚本修正（仅脚本，无需重启当前服务）**：9r-deploy.sh 将 ~/.local/bin 前置，统一使用 launchd 的 Node 22.22.3 / npm 10.9.8；npm install 失败立即停止；npm run build 单独注入 /tmp/9router-build.* 临时 DATA_DIR，并通过 EXIT trap 清理，部署后的 DB 检查仍始终指向生产 ~/.9router。已通过 bash -n 与 diff 检查；当前生产构建和运行进程未因这次脚本修改而重启。
- **发布前回滚备份**：私有目录 ~/.9router-upgrade-backups/pre-version-tailscale-fix-20261115-133120/，权限 700，约 1.3GB。包含生产 SQLite 在线一致性备份、旧 .next（BUILD_ID v2yjQC8rvn5__KId2hMYp）、launchd plist、package-lock、版本元数据、表计数、必要凭据及 Tailscale 状态目录副本；备份 SQLite quick_check/integrity_check 均为 ok。
- **生产接口验收**：/api/health 返回 ok；/api/version 返回 currentVersion=0.5.116、latestVersion=null、hasUpdate=false；/v1/models HTTP 200，627 models；new-api 容器经 host.containers.internal:20128 访问 PASS。部署脚本的五项检查全部通过，近 100 行日志 malformed=0。
- **生产数据库对账**：journal_mode=delete、synchronous=2(FULL)、mmap_size=0、quick_check=ok、integrity_check=ok，无 data.sqlite-wal/-shm。与发布前 SQLite 备份逐表计数完全一致：_meta=4、apiKeys=3、combos=3、kv=36、providerConnections=14、providerNodes=3、proxyPools=1、requestDetails=1000、settings=1、usageDaily=41、usageHistory=19919。
- **Tailscale 验收边界**：Apple Silicon 实机解析器定位到 /opt/homebrew/bin/tailscale 与 /opt/homebrew/bin/tailscaled（1.104.7）；使用独立 /tmp stateDir 启动 userspace daemon，成功创建 socket，CLI status 返回 NeedsLogin。测试进程已停止，清理了临时 stateDir 和本次 smoke 创建的默认 logpolicy 文件目录；没有执行 tailscale up，没有改动生产 Tailscale state、登录或 Funnel。部署后日志没有新增 /usr/local/bin/tailscaled ENOENT；生产当前未运行独立 tailscaled 进程，登录状态仍为未登录，未把它误报为登录成功。
- **结论**：版本更新检查、宿主机 API、跨容器请求、数据库完整性/数据对账和 Tailscale 二进制发现均通过；新源码已正式部署。未执行付费 Provider 生成请求，也未改变 Tailscale 登录状态。

### 4.1.15 2026-11-15 手机响应式 UI 定制（隔离验收）

- **目的与范围**：基于 `feat/combo-health-fallback @ 440cb4ee`，在独立 worktree `/tmp/9router-mobile-responsive-1115` 和分支 `feat/mobile-responsive-1115` 完成手机端仪表盘改造。保留桌面交互，后端路由、Combo、TLS、SQLite、授权及代理逻辑不作修改。
- **框架与导航**：`DashboardLayout` 改用动态视口 `dvh`、安全区域、移动端小边距和 `min-w-0` 滚动容器；新增 Endpoint / Providers / Combos / Usage 四项手机快捷底部导航；侧边菜单加入关闭按钮、Esc 退出及不可见时 `inert`，加大移动端触摸区域。
- **Header/Modal/Drawer**：Header 在手机端将搜索框放到独立整行，保留页面标题、语言及更多菜单，主题切换通过更多菜单访问；Modal 在手机端成为底部弹层；Drawer 自动使用手机全宽，允许内容独立滚动；Card、分页和输入控件调整手机间距及触摸尺寸。
- **重点页面**：Usage 请求明细与汇总按 `md` 断点切换为可读的移动端卡片，桌面仍用原表格；概览指标手机两列。Combos 视觉模型池在小屏改为可触摸的上移/下移/删除列表；Endpoint URL/云隧道/Tailscale 与 API Key 操作自动换行；Providers 筛选和测试结果弹窗适配小屏。未改动查询、持久化或敏感请求详情的授权边界。
- **真实浏览器回归**：新增 `tests/smoke/mobile-layout.cjs`，使用本机 headless Google Chrome + `playwright-core`、独立临时 `DATA_DIR`、独立端口 `20129` 和测试登录信息。**320/360/390/430/768/1280px × Endpoint/Providers/Combos/Usage Details/Usage Overview 共 30 组页面全部 PASS**；检查水平滚动溢出、手机导航显示/路由跳转、菜单打开/Esc 关闭、移动端搜索框宽度、请求卡/桌面表切换、全宽 Drawer 以及 API Key 弹窗可见性。临时服务停止并自动清理数据。
- **工程验收**：Node `v22.22.3` / Next `16.4.6`，独立 `DATA_DIR=/tmp/9router-mobile-build-data-1115` 的 `npm run build` exit 0，最终 BUILD_ID `7pn00nIhnDjqN5u0CDxPf`；11 个定向 Vitest 文件 **107/107 PASS**。ESLint 当前范围与正式源码 baseline 都为 **37 errors / 16 warnings**，按照文件 + ruleId + severity 比对 **新增问题 0**（均为既有诊断），`git diff --check` PASS。
- **验收限制**：上述是 Chrome 移动视口及桌面视口测试，**尚未在真实 iOS Safari、Android Chrome 真机**上完成交互验收；非核心的其他管理页仍可能需要针对性微调。Browser smoke 测试通过不代表全站所有页面均无移动端问题。
- **发布边界（本节隔离验收时的历史状态）**：当时仅验证源码与隔离构建，未部署生产。随后正式发布、生产 DB 对账及手机浏览器回归见 §4.1.16。

### 4.1.16 2026-11-15 手机响应式 UI 正式部署与生产复核

- **发布源码**：`feat/combo-health-fallback @ ed2b705fd69bad7edbd96ac2489fbcf8541f5ba7`（UI 代码提交 `69661e86`、验收文档 `ed2b705f`）。发布前源目录 clean，HEAD 与 `origin/feat/combo-health-fallback` 一致；无数据库/代理业务逻辑代码改动。
- **回滚备份**：`~/.9router-upgrade-backups/pre-mobile-responsive-20261115-195227/`（私有权限 700，约 1.1 GB），保存旧 `.next`（BUILD_ID `3OZBXHGfH1VAUj_7Skzqy`）、生产 SQLite 在线 `.backup`、11 张表计数、必要认证/配置文件、launchd plist、package-lock 和源码 SHA。备份 SQLite `quick_check=ok`、`integrity_check=ok`；必要时先回滚旧构建，数据库快照留作应急恢复，不应无条件覆盖持续写入的生产数据。
- **独立构建**：`PATH` 选择 Node `v22.22.3` / Next `16.4.6`，正式代码在独立临时 `DATA_DIR=/tmp/9router-mobile-prod-build-20261115-195227` 下执行 `npm run build` exit 0；新 BUILD_ID `4K5h65F6p-00UeTYy_3WD`，root / standalone 均为 app `0.5.116`。未使用 CLI pack，CLI 独立版本 `0.5.119` 不变。
- **发布**：执行 `./9r-deploy.sh --skip-build`，exit 0，launchd `com.9router.local` 新 PID `78004`。脚本五项检查通过：宿主机 `/v1/models`、new-api 经 `host.containers.internal:20128`、DB journal_mode、运行日志近百行 `malformed=0`、launchd 正常。`/api/health` 返回 `ok:true`；`/api/version` 返回 `currentVersion=0.5.116 / latestVersion=null / hasUpdate=false`；匿名 `/dashboard` HTTP 307、`/login` HTTP 200。
- **生产 DB 复核**：`journal_mode=delete`、`synchronous=2 (FULL)`、`mmap_size=0`、`quick_check=ok`、`integrity_check=ok`，无 WAL/SHM 文件。与备份逐表计数 **11/11 完全一致**：`_meta=4`、`apiKeys=3`、`combos=3`、`kv=36`、`providerConnections=14`、`providerNodes=3`、`proxyPools=1`、`requestDetails=1000`、`settings=1`、`usageDaily=41`、`usageHistory=19919`。
- **上线构建手机回归**：使用正式 `.next/standalone` 构建，在**独立端口 20129 和临时 DB（不是生产授权态）**运行 `tests/smoke/mobile-layout.cjs`，6 种视口（320/360/390/430/768/1280）× 5 页面共 **30/30 PASS**；移动导航、路由跳转、请求详情 Drawer 和弹窗均 PASS。线上实际 `/_next/static/chunks/5497-f3c76182ddd38994.js` 包含 `Quick navigation`，经生产 HTTP 200，确认新的手机端 Client JS 已由线上提供。未执行真实付费模型请求。
- **限制与后续**：这证明生产版本含手机 UI 与同一构建产物的 Chrome 浏览器视口行为，**不等于已在真实 Android 手机 / iOS Safari 上登录交互验收**；Safari 安全区、软键盘、特殊长模型名等可按实际使用反馈继续微调。保留回滚备份直到真机验收稳定。

### 4.1.17 2026-12-02 v0.5.123 上游同步与隔离验收

- 上游：`5ae63d22847e07042e235b40e1d926b65e509013` / v0.5.123；较 v0.5.119 新增 35 commits，152 files。融合提交 `6a006e95`，双父为 fork `f6c6ccd6` 与 upstream `5ae63d22`。
- 独立 worktree / `sync-upstream-1202-v0.5.123`；仅 `CHANGELOG.md` 与 `open-sse/handlers/chatCore.js` 发生文本冲突。保留 fork 移动 UI 记录、`comboName` 与 `providerOverrides` 参数语义；上游其他改动正常合并。SQLite DELETE/FULL/mmap=0、Combo cooling、TLS fail-closed、Netlify 禁用、请求明细归因与移动端定制均保留。
- 定向回归：20 files / 289 tests PASS。全量 unit 同环境、相同 lockfile 依赖、独立 DATA_DIR 对照：融合分支 4392 passed / 41 failed / 27 pending / 1 TODO；纯上游 4331 passed / 42 failed / 27 pending / 1 TODO。按文件及完整用例名比较 NEW REGRESSIONS=0，FIXED=1，无新增失败文件。单测环境 Node v25.8.1 / Vitest v4.1.12；未宣称全量零失败。
- 构建：按 launchd PATH 使用 Node v22.22.3 / npm 10.9.8 / Next.js 16.4.6，独立临时 DATA_DIR 下 `npm run build` exit 0；BUILD_ID `b_fjJkuK2-r7Hy3es5O9i`，根应用、CLI、standalone 版本均 0.5.123，未运行 CLI pack。
- 隔离 smoke：独立 HOME、DATA_DIR 和 127.0.0.1:20129，health OK，version currentVersion=0.5.123 / latestVersion=null / hasUpdate=false，models=979，匿名 dashboard=307。SQLite journal_mode=delete、synchronous=2、mmap_size=0、quick_check=ok、integrity_check=ok；backupSchemaVersion=3、appVersion=0.5.123，两张明细表均含 comboName/requestedModel，无 WAL/SHM。Chrome mobile smoke 30/30 页面及导航、Drawer、Modal PASS；临时服务已停止。`bash -n 9r-deploy.sh`、diff check PASS。
- 本轮为源码同步与集成验收，不是生产上线；未重启 launchd、未覆盖生产构建、未修改生产数据库、未执行付费模型请求。正式发布需另行备份、构建、部署及生产验收。

### 4.1.18 2026-12-03 v0.5.123 正式部署与生产验收

- **发布源码**：`feat/combo-health-fallback @ 765e9411d7a5c321fb9893d42b12561e47216de8`，包含融合提交 `6a006e95`；发布前工作区 clean，HEAD 与 origin 一致。线上旧 app 0.5.116，旧 BUILD_ID `1QF3fOnQeagxWmE43aVcF`，旧 PID 1297。
- **私有回滚备份**：`~/.9router-upgrade-backups/pre-v05123-20261203-1012/`（目录 700，DB 600，约 1.4G），保存在线 SQLite `.backup`、旧 `.next`、旧 `node_modules`、旧 lockfile、launchd plist、必要认证标识、发布 SHA、前后 BUILD_ID 及 11 张表的计数。备份库 DELETE、quick_check/integrity_check 均 ok；不上传、不提前删除。回滚优先恢复旧构建及匹配依赖，不默认覆盖仍可能有新写入的生产 DB。
- **部署方式**：复用 §4.1.17 同一发布提交的已验收构建与依赖（Node 22.22.3 / npm 10.9.8 / Next 16.4.6），核验 HEAD、BUILD_ID、standalone version、lockfile 后旁路准备，再替换正式目录构建与依赖；保留旧目录而非在运行中的 `.next` 内重新构建。新 BUILD_ID `b_fjJkuK2-r7Hy3es5O9i`，app/standalone 0.5.123。执行 `./9r-deploy.sh --skip-build` exit 0，launchd 新 PID 57376。
- **生产接口验收**：health ok、version currentVersion=0.5.123 / latestVersion=null / hasUpdate=false，`/v1/models` 返回 651 个模型，匿名 dashboard 307；new-api 容器经 `host.containers.internal:20128` 访问 PASS，近 100 行日志 malformed=0。
- **数据库对账**：journal_mode=delete、synchronous=2(FULL)、mmap_size=0、quick_check=ok、integrity_check=ok，appVersion=0.5.123、backupSchemaVersion=3，两张明细表的 comboName/requestedModel 字段均存在，无 WAL/SHM；11/11 表计数完全一致：`_meta=4, apiKeys=3, combos=3, kv=35, providerConnections=14, providerNodes=3, proxyPools=1, requestDetails=1000, settings=1, usageDaily=48, usageHistory=20094`。
- **结论**：v0.5.123 已正式上线，生产验收通过。复用已通过隔离 smoke 的构建，未在生产环境重新跑全量单测、未调用付费模型或执行所有 Provider 的端到端测试；未清理回滚备份及验收 worktree。


### 4.1.19 2026-12-17 v0.6.3 上游同步与隔离验收

- **同步基线**：Fork `000826f49261fc6d6732381f754f0a1bdb1f50ec`，上游 `44e0aa4ffabc1ea8665b12a5de2a5bfb127a9cfd`（v0.6.3）；上游相对 Fork 增加 120 commits。使用独立 worktree `9router-sync-upstream-1217-v063`，21 个文本冲突已全部解决，无未合并路径。 融合提交 `29c85de3fa323e3acbb25a73762575855192e1e8`，双父为 Fork `000826f4` 与 upstream `44e0aa4f`。
- **冲突策略**：Dashboard 采用上游 v0.6.3 的页面结构、视觉系统与性能优化，不再保留第二套自定义页面；只补充移动端 visual viewport / 软键盘适配、触控尺寸和必要的 Fork 数据/业务能力接线。保留 Combo 失败记忆、request-scoped safety fallback、`comboName` / `requestedModel` 归因、请求明细读权限与 SQLite 写入重试、TLS fail-closed、Netlify Relay 安全策略、Tailscale 路径解析及 macOS launchd 部署脚本。
- **关键数据保护**：`src/lib/db/schema.js` 仍为 `journal_mode=DELETE`、`synchronous=FULL`、`mmap_size=0`；新增列及历史兼容迁移保留。未访问、复制或修改生产 SQLite 数据库。
- **定向回归**：18 个核心测试文件，159 passed / 3 skipped，17 个文件通过、1 个文件按既有 skip 条件跳过；覆盖 Combo、请求级安全拒绝、API Key、请求明细重试、TLS、Netlify Relay、Tailscale、版本检查及 Dashboard 鉴权。
- **全量 Unit 同环境对照**：Node `v25.8.1` / Vitest `v4.1.12`，相同运行器与隔离 `DATA_DIR`。融合分支 4,849 tests：4,776 passed / 42 failed / 30 skipped / 1 TODO；纯上游 4,789 tests：4,715 passed / 43 failed / 30 skipped / 1 TODO。按完整失败用例名比较 `NEW REGRESSIONS=0`、`FIXED=1`；Fork 新增 60 个测试、9 个测试文件均未产生失败。全量套件仍有上游已有失败，不能表述为零失败。
- **静态检查**：Fork 修改涉及的 70 个 JS 文件执行 ESLint，并与纯上游同版本对照；按文件/规则统计没有新增 lint 类别或数量（融合分支 18 项、上游 20 项），修复上游 Combo 页缺失的 `Link` 导入及过时选择状态 effect。`bash -n 9r-deploy.sh`、`git diff --check` 均 PASS。
- **构建与页面**：按 launchd PATH 使用 Node `v22.22.3` / npm `10.9.8`，Next.js `16.5.2` 的 `npm run build` exit 0，root / CLI / standalone 版本均 `0.6.3`，BUILD_ID `Zj5P9NLtEtmApGXuN1Z72`。移动端 smoke：320/360/390/430/768/1280px × 5 个核心页面共 30/30 PASS；菜单开关、底部导航跳转、全宽请求 Drawer、Modal 可见性 PASS。该检查为隔离浏览器视口测试，不等同于真机 Android/iOS 验收；本轮 ADB 未连接设备，未声称已复测真机软键盘。
- **发布边界**：本次只完成源码融合和隔离验收；未执行生产部署、未重启 `com.9router.local`、未覆盖生产 `.next` / `node_modules`、未读写生产 DB。正式分支 `feat/combo-health-fallback` 已 fast-forward 至 `e73ac017` 并 push 到 `origin`；生产部署须另行授权。

### 4.2 高频冲突文件预判

以下文件是本 fork 改动最集中的地方，上游若动同区域必然冲突：

| 文件 | 本 fork 的改动 |
|---|---|
| `src/lib/db/schema.js` | PRAGMA_SQL 改 DELETE 模式；两表加 comboName/requestedModel 列 |
| `open-sse/services/combo.js` | comboHealthState 失败记忆 Map + 冷却逻辑 |
| `open-sse/handlers/chatCore/*.js` | 8 个调用点透传 comboName/requestedModel |
| `src/lib/db/repos/requestDetailsRepo.js` | record 构建 + INSERT 9 列 |
| `src/app/(dashboard)/dashboard/usage/**` | 仪表盘明细列/筛选/Health 卡/冷却横条 |

**冲突解决原则：**

1. **schema.js 的 PRAGMA** —— **必须保我们的**（`journal_mode=DELETE` + `synchronous=FULL` + `mmap_size=0`）。上游是 WAL，合错会导致 DB 再次损坏（见 §6.4）
2. **新增列** —— 两边都保留，注意 `syncSchemaFromTables` 的 ALTER 逻辑别被覆盖
3. **combo.js 降级逻辑** —— 保我们的 `comboHealthState`，但上游若重构了 `handleComboChat` 结构，需把三处接线（入口过滤/成功清除/失败记录）重新接到新结构上
4. **handler 透传** —— 上游若新增调用点，需同步补 `comboName`/`requestedModel` 参数

### 4.3 冲突解决后的检查清单

```bash
# 1. 确认 PRAGMA 没被上游覆盖（最关键！）
grep -A3 'PRAGMA_SQL' src/lib/db/schema.js | grep -i 'journal_mode'
# 期望：journal_mode = DELETE

# 2. 确认降级逻辑还在
grep -n 'comboHealthState' open-sse/services/combo.js | head -3

# 3. 跑单测
npx vitest run tests/unit/combo-health-fallback.test.js

# 4. 构建 + 部署 + 验证
./9r-deploy.sh
```

---

## 5. 构建与运行

### 5.1 一键发版（推荐）

**只从 `feat/combo-health-fallback` 构建/部署当前自定义版本。**

```bash
cd ~/tujia_workspace/9router
git fetch origin
git checkout feat/combo-health-fallback
git pull --ff-only origin feat/combo-health-fallback
git status
git rev-parse HEAD
git rev-parse origin/feat/combo-health-fallback

./9r-deploy.sh                  # npm install → npm run build → launchctl 重启 → 5 项验证
./9r-deploy.sh --skip-build     # 跳过构建，只重启+验证（改 plist/数据时用）
./9r-deploy.sh -h               # 帮助
```

**脚本做的 5 项验证**：launchd PID / 宿主机 `/v1/models` / new-api 跨容器访问 / `journal_mode=delete` / 日志无 `malformed`。全绿才 exit 0。

### 5.2 运行方式

本地通过 **macOS launchd** 服务管理：

```bash
# 服务配置文件
~/Library/LaunchAgents/com.9router.local.plist
```

**plist 关键配置：**

```xml
<key>ProgramArguments</key>
<array>
    <string>/Users/qitmac001720/.local/bin/node</string>
    <string>/Users/qitmac001720/tujia_workspace/9router/custom-server.js</string>
    <string>--port</string>
    <string>20128</string>
</array>
<key>WorkingDirectory</key>
<string>/Users/qitmac001720/tujia_workspace/9router</string>
<key>RunAtLoad</key>
<true/>
<key>KeepAlive</key>
<true/>
<key>ThrottleInterval</key>
<integer>10</integer>
```

- **RunAtLoad** = true → 登录后自动启动
- **KeepAlive** = true → 进程退出后自动重启（`ThrottleInterval=10` 秒防抖）
- **WorkingDirectory** → **必须指向源码仓库根**（launchd 默认 cwd=`/`，`next start` 找不到 `.next` 会起不来）
- **数据目录** → `~/.9router`（plist 中**不设** `DATA_DIR`，走源码默认值）
- **日志** → `~/.9router/logs/9router-local.{out,err}.log`

### 5.3 服务管理命令

```bash
# 查看状态（第一列=PID，第二列=退出码，0 为正常）
launchctl list | grep com.9router.local

# 重启（服务中断几秒）
launchctl kickstart -k "gui/$(id -u)/com.9router.local"

# 停止
launchctl unload ~/Library/LaunchAgents/com.9router.local.plist

# 启动 / 修改 plist 后重新加载
launchctl load ~/Library/LaunchAgents/com.9router.local.plist
```

> ⚠️ **plist 只在 load 时读取**：改完必须 `unload` + `load` 才生效，热改无效。

### 5.4 源码构建（手动，一般不需要）

```bash
cd ~/tujia_workspace/9router
npm install
npm run build
```

> 宿主机 32G 内存，`next build` 无压力（容器时代 2G 必 OOM，这是放弃容器的原因之一）。

---

## 6. 当前开发分支功能说明

**分支名：** `feat/combo-health-fallback`

**当前正式分支源码/线上版本（2026-11-15）：** `feat/combo-health-fallback` 已同步 upstream/master `1855aa44` / tag `v0.5.119`，并纳入手机 UI（发布代码 SHA `ed2b705f`；发布记录见 §4.1.16）。生产 BUILD_ID `4K5h65F6p-00UeTYy_3WD`，Next.js `16.4.6`、launchd 部署时 PID `78004`；根应用 `0.5.116`、CLI `0.5.119` 保持独立。移动端上线构建浏览器冒烟测试通过，尚待真机体验验收。

**领先 master：** 动态查询：`git rev-list --count master..feat/combo-health-fallback`

### 6.1 核心功能

#### 🔁 Combo 失败记忆（降级策略增强）

官方版的 combo 只有简单顺序回退，无失败记忆——404 的模型每个请求都要先撞一遍。

本 fork 新增 `comboHealthState` Map（key=`combo名::模型`）：

| 失败类型 | 冷却 |
|---|---|
| 404 / 401 / 403 | 2 分钟；连续 ≥3 次 → 15 分钟 |
| 429（带上游 retry） | 上游时间，封顶 30 分钟 |
| 502 / 503 / 504 | 不记 |
| 成功 | 清记录（自然半开恢复） |

入口自动跳过冷却中模型（日志 `skipping cooling models`）；**全员冷却时硬试**，不直接 503。

实现：`open-sse/services/combo.js`，单测 `tests/unit/combo-health-fallback.test.js`。

#### 📊 仪表盘增强

- 明细表新增 Status / Error / Account / **Combo** 列
- 日期快捷筛选（今天/24小时/7天/30天）、Status 下拉、Error 关键字搜索、Combo 下拉
- 概览 Health 卡（成功率 + 成功/失败/总数）
- Combos 页冷却横条（冷却中模型 + 失败次数 + 状态码 + 恢复倒计时）

#### 🏷️ 明细来源字段 comboName / requestedModel

之前明细只记最终落地的 provider/model，无法区分"哪个 combo 路由来的 / 客户端原始请求的 model"。

| 字段 | combo 请求 | 直连请求 |
|---|---|---|
| `comboName` | combo 名称 | null（前端显示 —） |
| `requestedModel` | 客户端原始 `body.model` | 客户端原始 `body.model` |

落盘到 `requestDetails` + `usageHistory` 两表（启动时 `syncSchemaFromTables` 自动补列）。

#### 💾 DB 写入重试

`requestDetailsRepo.flushToDatabase` 遇 `SQLITE_BUSY` / `database is locked` / `disk I/O error` 退避重试 4 次（50/100/200/400ms），其余错误不重试。此前批量写失败即整批丢弃（对应上游 issue #3488 的"usage 行静默丢失"）。

### 6.2 关键改动文件

| 文件 | 修改内容 |
|---|---|
| `src/lib/db/schema.js` | **PRAGMA 改 DELETE 模式**（治本）；两表加 comboName/requestedModel 列 |
| `open-sse/services/combo.js` | comboHealthState 失败记忆 + 冷却逻辑 |
| `open-sse/handlers/chatCore/*.js` | 8 个调用点透传 comboName/requestedModel |
| `src/lib/db/repos/requestDetailsRepo.js` | record 构建 + INSERT 9 列 + 写入重试 |
| `src/lib/db/repos/usageRepo.js` | INSERT 14 列 |
| `src/app/(dashboard)/dashboard/usage/**` | 明细列/筛选/Health 卡/冷却横条 |
| `9r-deploy.sh` | 一键发版脚本（自建，非上游） |

### 6.3 为什么不合回 master

自用分支，改动高度定制（绑定本机 launchd 部署形态、本地仪表盘偏好），合回上游无意义。

### 6.4 ⚠️ 最重要的一条：SQLite PRAGMA 不能回退到 WAL

**背景**：本机 9Router 曾因 **WAL 模式 + podman virtiofs bind mount 的 mmap 一致性 bug** 导致 SQLite **6 次损坏**。

**根因**：源码 `src/lib/db/schema.js` 的 PRAGMA_SQL 写死 `journal_mode = WAL`，每次启动都把库切回 WAL。**只改运行时 PRAGMA 无效**（重启即回退），必须改源码。

**当前值（必须保持）**：

```js
PRAGMA journal_mode = DELETE;
PRAGMA synchronous = FULL;
PRAGMA mmap_size = 0;
```

**合并上游时，如果这个 PRAGMA 被上游覆盖回 WAL，DB 会再次损坏。** 部署后务必验证：

```bash
sqlite3 -readonly ~/.9router/db/data.sqlite "PRAGMA journal_mode;"   # 必须回 delete
```

> 现已是宿主机直跑（非容器），virtiofs 这一层已消失，但 DELETE 模式仍保留（个人网关并发极低，无性能损失）。

### 6.5 配置示例（客户端接入）

| 客户端 | 配置 |
|---|---|
| Claude Code | `ANTHROPIC_BASE_URL=http://localhost:20128` + API key |
| Codex CLI | `OPENAI_BASE_URL=http://localhost:20128/v1` |
| Cline/Continue/RooCode | Provider 选 OpenAI Compatible，Base URL `http://localhost:20128/v1`，model 填 combo 名 |

---

## 7. 常用命令速查

```bash
# ========== 同步上游 ==========
cd ~/tujia_workspace/9router
git fetch upstream
git checkout master && git merge upstream/master && git push origin master

# ========== 合并到开发分支 ==========
git checkout feat/combo-health-fallback
git merge upstream/master
# 解决冲突后（重点检查 schema.js 的 PRAGMA！）：
git add -A && git commit -m "merge: 合并 upstream/master"
git push origin feat/combo-health-fallback

# ========== 构建与发版 ==========
# 当前自定义版本只从 feat/combo-health-fallback 发布
git checkout feat/combo-health-fallback
git pull --ff-only origin feat/combo-health-fallback
git status
git rev-parse HEAD
./9r-deploy.sh                  # 完整（install + build + 重启 + 验证）
./9r-deploy.sh --skip-build     # 只重启+验证

# ========== 服务管理 ==========
launchctl kickstart -k "gui/$(id -u)/com.9router.local"    # 重启
launchctl list | grep com.9router.local             # 状态
launchctl unload ~/Library/LaunchAgents/com.9router.local.plist   # 停

# ========== 运行测试 ==========
npx vitest run tests/unit/combo-health-fallback.test.js

# ========== 健康检查 ==========
curl -s -m 5 http://localhost:20128/v1/models | head -c 120
sqlite3 -readonly ~/.9router/db/data.sqlite "PRAGMA journal_mode;"   # delete
sqlite3 -readonly ~/.9router/db/data.sqlite "PRAGMA quick_check;"    # ok
```

---

## 附：相关文档

| 文档 | 内容 |
|---|---|
| `HANDOFF.md` | 项目交接（当前状态、待办、变更记录） |
| `MAINTENANCE.md` | 维护手册（架构、排查、SQLite 恢复 SOP、发版流程） |
| `../ObsidianNotes/AgentSync/knowledge/9router-knowledge.md` | 知识库（部署形态、用量查询、故障案例） |
