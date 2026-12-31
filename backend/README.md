# 危废监管服务

本服务是运行在本机的演示环境。Java 21、Maven Wrapper 3.3.4、Maven 3.9.11 和 Spring Boot 4.0.9 组成可独立启动的模块化单体。JAR 已包含 SQLite JDBC 驱动和虚构样本。运行无需 Python、Node 或额外数据库进程。若需显示网页，先准备两个前端构建目录。

## 开发与启动

在本目录使用 JDK 21，首次构建需要联网获取 Maven 和未缓存的依赖。PowerShell 命令如下。

```powershell
.\mvnw.cmd clean verify
java -jar .\waste-bootstrap\target\waste-bootstrap.jar
```

服务默认绑定 `127.0.0.1:18091`。可访问 [健康检查](http://127.0.0.1:18091/api/v1/health) 和 [工作台状态](http://127.0.0.1:18091/api/v1/state)。默认只开放 API。在本目录启动时，使用 `../data/preview-dongguan.sqlite3`。空库默认使用东莞模拟样本，旧园区库 `../data/supervision.sqlite3` 保持原样。可按下例指定个人演练库。不要存入真实敏感信息或凭证。

```powershell
$db = Join-Path (Get-Location).Path 'target\local-demo.sqlite3'
$portal = (Resolve-Path '..\frontend\dist').Path
$ims = (Resolve-Path '..\ims\dist').Path
java -jar .\waste-bootstrap\target\waste-bootstrap.jar --server.port=8791 "--waste.db=$db" "--waste.portal=$portal" "--waste.ims=$ims"
```

上例将 [门户](http://127.0.0.1:8791/) 和 [监管工作台](http://127.0.0.1:8791/ims/#registry) 挂到同一服务。两个静态目录参数可独立启用，均要求传入含 `index.html` 和 `assets/` 的构建产物绝对路径。历史入口 `/app.html` 由门户构建提供。API 不回退到前端 HTML。示例库在本地构建目录内，长期保存请将路径改到构建目录之外。

容器启动时可显式添加 `--waste.container=true --server.address=0.0.0.0`。只应把宿主端口发布到 `127.0.0.1`，将数据库放入独立可写卷，保留本地主机名与来源检查。该演示服务不适合开放公网。

## 依赖和职责

依赖方向为 `waste-bootstrap → waste-regulation → waste-contracts`。同一批次、预警、计量和审计需要在一次事务内完成，归属同一监管业务模块。

| 位置 | 职责 |
| --- | --- |
| `waste-contracts` | 仅依赖 JDK，定义 JSON 响应信封 |
| `waste-regulation/interfaces` | HTTP 路由和请求、响应 DTO |
| `waste-regulation/application` | 查询、下载及动作执行用例，依赖领域仓储端口 |
| `waste-regulation/domain` | 操作者、档案、监测、批次和工单状态转换，封装事务内变更集合 |
| `waste-regulation/infrastructure` | SQLite JDBC 适配器、SQL 和首次初始化数据 |
| `waste-bootstrap` | 组装应用、Spring MVC、Spring Security 无状态过滤链、错误映射和可选同源预览 |

持久化采用原演示库的 SQLite 表结构，保留 `meta` 全局版本、`sequence` 流水、`records` 业务记录、`revisions` 历史版本和 `attachments` 附件。没有 MySQL、Redis 或外部 AI 服务依赖。新增业务档案需同步检查字段白名单、编号前缀、编辑岗位、引用和删除规则。大规模数据使用前需要拆分当前全量快照查询并实施基于身份的数据隔离。

## 版本化 HTTP 契约

| 方法和路径 | 内容 |
| --- | --- |
| `GET /api/v1/health` | 返回服务名称与本地实例标识 |
| `GET /api/v1/state` | 返回 `version`、`today`、`current` 和权限范围内的 `data`。业务状态要求有效登录 |
| `GET /api/v1/account` | 当前个人资料、可分配岗位和有权管理的员工 |
| `POST /api/v1/account/{login,logout,update,employees}` | 登录、退出、修改凭据和新建员工，见[接口契约](../docs/backend/api-contracts.md) |
| `POST /api/v1/action` | 提交一项操作，成功后返回最新完整状态 |
| `GET /api/v1/file/{id}` | 核对 SHA-256 摘要后按附件形式返回二进制原件 |

除附件下载成功外，响应均采用 `{"code":"0","message":"success","data":…}` 结构。业务拒绝使用非 2xx HTTP 状态和非零业务码，数据为空。常见情况为输入错误 400、账号或岗位受限 403、记录不存在 404、方法不匹配 405、版本冲突 409、上传过大 413 和格式不支持 415。

以下请求示例适用于新建演练库的首个版本。需先登录审批岗位并携带会话。实际提交前应先读取工作台状态并核对批次。

```json
{
  "version": 1,
  "account": "demo02",
  "role": "审批员",
  "action": "approve",
  "key": "batches",
  "id": "PC-2612-072",
  "fields": { "note": "已核对演示材料" }
}
```

| 业务表 | 可提交动作 |
| --- | --- |
| 档案与管理类资源 | `save`、`delete`。新建时省略 id，已关联档案限制更名和删除 |
| `batches` | `save`、`approve`、`reject`、`resubmit`、`book`、`assign`、`assignMany`、`setRoute`、`reassign`、`driverNode`、`handover`、`receive`、`dispose`、`correct`、`link`、`upload`、`linkRecords` |
| `alerts` | `save`、`inspect`、`return`、`close` |
| `dossiers` | 改造档案、周计划及废水单据，见[业务动作与字段](../docs/backend/api-contracts.md#单据与节点)。收水联单支持 [linkRecords](../docs/backend/api-contracts.md#全链批次号) |
| `logs` | 自动记录操作，禁止手工覆盖 |

操作身份由服务端根据会话和有效账号确定。客户端如携带账号或岗位，两者都须与登录身份相符。启用企业首次使用档案名称和认证联系电话。员工在企业个人中心创建。默认本机东莞新库启用[五端一键登录](../README.md#五端一键登录)。调度员和驾驶员沿用内置岗位，服务端在指定窗口使用本机临时口令。已绑定专用员工的旧库沿用原授权。除[四个固定示例](../README.md#手动登录的固定示例)外，未改密的平台账号使用本机生成的临时口令。服务端不向浏览器公开临时口令文件，外部身份认证与号码查验仍待接入。

### 账号升级与回退

- 启动前备份完整 SQLite 库。升级在一个写事务中新增 `auth_accounts` 和 `auth_audit`，按企业及原用户主键补齐缺失的身份映射。跨类型登录名必须唯一，冲突时回滚，先核对原档案再重试。业务记录、版本和计数器保持原值。
- 密码更新和员工创建单独写账号审计，不改变业务版本。已改密码保存为带独立盐的 PBKDF2-HMAC-SHA256 摘要，账号停用或凭据变化会使旧会话失效。服务重启后需重新登录。
- 回退前先停止服务并另存当前库及完整业务目录，使用升级前的配套程序和库副本启动隔离实例。新账户、密码变更和新增业务数据不在旧副本中，禁止用旧程序直接对升级库执行写入。

## 一致性与验证

- 首次空库初始化写入 `waste-regulation/src/main/resources/demo/state.json` 中的虚构样本。样本业务日为 2026-12-17，后续操作时间来自服务器时钟。
- 写入先通过 `BEGIN IMMEDIATE` 取得锁，再校验版本。主记录、设备读数、预警、操作账号、历史记录和附件一次提交。过期请求应重新拉取记录核对，避免直接重放。
- 同车拼单要求代码、去向和时段一致，交接量或申报量总和不得超载。处置记录须与签收量一致。更正签收量后，旧回执失效，相关未结工单需要补证。
- 液位达到配置值可触发预警，绝对计量差额大于设定吨数时产生核查工单。停用规则不会自动关闭历史工单。仅使用虚构 PNG、JPEG 或 PDF 做附件演练，单件不超过 1 MiB。
- 11 项本地隔离测试使用随机端口和临时 SQLite 库，覆盖全流程状态机、拼车约束、计量更正、岗位与账号、双向设备读数、并发写、附件及真实 HTTP 请求。测试源和报告留在本机。若运行中的 JAR 占用默认产物，可用 `.\mvnw.cmd "-Dwaste.build.dir=target/verify" clean verify` 分开验证。
