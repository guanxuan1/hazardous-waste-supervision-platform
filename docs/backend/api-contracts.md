# HTTP API v1

当前服务用于本机虚构样本演示。所有 JSON 接口返回 `{code, message, data}`，成功时 code 为字符串 `"0"`。前端仅在状态码、信封和数据结构同时符合约定后使用结果。

| 方法和路径 | 调用场景 | 成功结果 |
| --- | --- | --- |
| GET `/api/v1/health` | 启动检查 | data 包含应用名和本机实例标识 |
| GET `/api/v1/state` | 读取工作区、刷新 | data 包含 version、today、current、data、forecast。current 为已登录账号，内层 data 为按范围过滤的 19 类集合 |
| GET `/api/v1/models/forecast` | 周预测 | 与同一版本工作区的 forecast 一致，含可见点位、参考样本及回测 |
| GET `/api/v1/models/dispatch?ids=…` | 智能调度预演 | 版本、候选、排除原因、运力和 A/B/C 三套配载结果 |
| GET `/api/v1/trace?ref=…` | 反查批次 | 产废批次返回 15 个证据节点、核对结果和授权可见的复核记录，废水返回收水联单及工单，多批返回候选列表。参见[模型接口](lab-api.md) |
| POST `/api/v1/action` | 保存、删除、审批或办理环节 | 新的授权范围内工作区快照。失败时原事务回滚 |
| GET `/api/v1/file/{id}` | 读取凭证 | 成功返回二进制及下载文件名，失败返回 JSON |

## 基础档案补录

沿用 `POST /api/v1/action` 的 save 和原岗位权限。补录字段清单见 `Archives.TYPES` 和 `FieldWork.plan`，校验见 `ArchiveProfile`。更新按提交字段合并，旧数据可分步补录。信用代码、设备出厂编号在各自档案内非空时唯一。合同 coveredCodes 引用品类代码，生效日不得晚于到期日。档案读取要求有效登录，按工作端、岗位和单位范围授权。

wastes 的 objectClass 正式分类需 classBasis，未判定用“待定性暂存/核查”。配置规则需 ruleVersion，已有版本的分类或规则变更需更新版本。设备 meterReview 登记“通过”需有效校准区间、证书编号及来源，液位、称重、流量另需误差、不确定度与正数稳定窗口。改造档案沿用 dossiers 的 project 新增版本，验收通过或需整改必须提交不晚于业务日的验收日期。

## 账户与会话

规则发布、模型卡、计量登记与预警流转共用登录身份和工作区版本。字段与失败分支见[批次校验与人工复核接口](lab-api.md#规则与模型版本)。

企业开户、受限补正、认领、找回与审批见[入驻接口说明](registration.md)。短信为演示，核准前不开放历史业务。

## 零散工业废水

授权会话通过 `GET /api/v1/state` 获取 `data.data.dossiers`。工作台按 `mine` 取本人待办，按 `recipient`、`taskRole`、`taskLabel` 显示去向，按 `dueDay`、`transferDueDay` 和对应超时字段展示时限。只读权限与办理权限分开。操作后刷新其他岗位页面，读取同号状态和 `events` 的机构、时间、意见。

使用 `POST /api/v1/action`，传当前 version、key 为 dossiers、原单 id、action 与 fields。新增时 id 为空，kind 为 filing、change、agreement、annual、pickup 或 quality。修改关联单据用 parent。按材料用途 upload，草稿移除用 deleteFile。submit、withdraw、approve、reject 对应提交、撤回、批准、退回。回执及版本保存在 submissionReceipt 与 submissions。

拉水依次使用 `requestCheck`、`classify`、`verifyPermit`、`submit`，支持 `remind`。处理中心处置员或该中心的调度员可 `reply` 回复作业时间、`approve` 派车。服务端给新派车单写入 `pickupFlowVersion=2`。驾驶员在“待转移”时依次接单、确认到达、核验类别与水量、上传现场影像、确认收水。`pickupStage` 依次为待接单、已接单、已到达、已核验、已收水。核验不计入已收运量。上传影像后 `collect` 将原核验值记为已收运量，进入“转移中”。

处置员 `receive` 独立复核接收，`waterReceipt` 登记等量处理量与回执，上传处置凭证后 `reconcile` 发起对账，企业 `settle` 确认。已派车但未标记新流程版本的历史联单仍在上传现场影像后通过 `collect` 录入实测值。旧联单没有 `pickupStage` 时无需补录接单和到达。检测报告使用 indicators 数组，核对 cmaChecked 后返回 filingReceipt。演示日历默认周一至周五，JVM 属性 waste.water.holidays 和 waste.water.workdays 可指定假日和补班日期。

## 已建档账号

所有写请求只接收同源 JSON。账号接口请求体上限 8192 字节。账号资料响应的 data 包含 `user`、`employees` 和 `roles`。用户字段为 id、type、account、name、phone、role、companyId、company、zone、initial。type 取 company、employee 或 platform，initial 表示仍使用初始密码。访客 user 为 null。账号资料不包含口令或摘要。

`demoLogins` 为原编号到中文登录账号的映射。默认空对象。仅本机东莞演示模式提供通过样本校验的四端入口，固定对应 demo01、demo05、demo02、demo08。其他岗位不列出。登录请求的 `account` 接受原编号、对应端名或有效的原中文岗位名，同一岗位共用登录次数限制。返回的 `user.account` 保留原编号。新密码、企业和员工账号沿用原有校验。

| 路径 | 作用和字段 |
| --- | --- |
| GET `/api/v1/account` | 获取个人资料。企业主可查看可分配岗位，改初始密码后还可读取所属员工列表 |
| POST `/api/v1/account/demo-pin` | 仅本机东莞演示启用，要求同源 Origin。`account` 传四个演示端之一的中文全名。仅当原样本仍启用且固定示例密码可登录时返回对应 8 位数字字符串。自定义为其他密码、传原编号、岗位名、短名或未匹配的名称均返回 null。未开放演示登录时返回 403。响应禁止缓存，不创建会话 |
| POST `/api/v1/account/login` | account、password。企业首次凭档案名称和档案联系电话登录。东莞本机演示支持四个固定样本、岗位短名及旧名，按原编号校验并限流。其他平台岗位由本机管理员分发独立临时口令 |
| POST `/api/v1/account/logout` | 提交空对象，注销会话并清除 Cookie |
| POST `/api/v1/account/update` | currentPassword 必填。password 为新密码，account 仅企业主可改，至少修改一项。初次更名必须同时修改初始密码 |
| POST `/api/v1/account/employees` | 仅已改密的企业主。name、phone、password、role，account 默认取电话数字。所属企业取会话，禁止跨单位或授予其他岗位。产废企业可添加企业经办人，处置单位可添加处置员、驾驶员和调度员 |

新密码为 8–72 个字符，不能与联系电话相同。联系电话支持 7–16 位数字及常用分隔符。登录后使用 HttpOnly、SameSite=Strict 的 `WASTE_SESSION` Cookie，作用路径为 `/`，有效期最长 8 小时。账号变更重新签发会话，其他会话失效。服务重启清空会话。

本机多开限定为同一服务端口的 `desk1.localhost` 至 `desk4.localhost`，沿用原本机入口和同源校验。旧窗口 5 和 6 返回 403。会话 Cookie 只属于签发它的主机。编号不参与授权，同编号标签页共享登录与退出。

业务接口在解析业务参数前验证会话，缺失或失效返回 HTTP 401、`UNAUTHENTICATED`、`data: null` 和 `Cache-Control: no-store`。健康检查、会话查询、登录退出、企业入驻及核验进度查询保留各自的公开入口。登录后的企业、员工及对应平台岗位按单位和任务范围读取记录与附件。企业和人员档案的电话掩码仅可在编辑原记录时保留原值。新增企业需提供有效档案号码。外部权威认证未接入。

### 四端岗位与数据范围

四端沿用原有账号类型和岗位。登录后以服务端返回的 `role`、`companyId`、`company` 和 `zone` 确定入口。原平台账号中的企业岗位仍为 `platform`，服务端按对应的正常企业档案解析单位编号和辖区。单位不匹配或无法唯一确定时，该账号无法登录。

首页、模块、二级页签与快捷入口由业务端统一组织。访问某页不授予查询其他企业或办理动作的权限。产业中心的企业记录中 `archiveMissing` 是服务端脱敏前算出的未登记字段名数组，空数组表示六个档案字段齐全。此字段不含原始联系方式。

`GET /api/v1/state` 的 `waterGeneration` 数组用于运营分析排行，按产废企业和月份各一条，仅含 `company`（企业名）、`zone`（辖区）、`period`（YYYY-MM）、`generated`（废水产生量，吨）。仅取可见企业的已登记月报。产业中心运维员可读取上述四项汇总，原始月报的读写权限保持不变。其他岗位仅返回其可见月报对应的汇总。

| 工作端 | 岗位 | 业务范围 |
| --- | --- | --- |
| 产废企业 | 企业经办人 | 本企业档案、申报、预约、批次及相关凭证。办理时可选正常处置单位 |
| 处置企业 | 处置员 | 本单位承接的业务、本单位人员及车辆，按原岗位办理受理、收运安排和接收 |
| 处置企业 | 驾驶员 | 任务中的驾驶员须与本单位驾驶员档案唯一匹配，仅查看本人车辆和获派任务 |
| 处置企业 | 已绑定处置单位的调度员 | 本单位承接的批次和拉水任务。批次预演、派车、改派及车辆维护限定本单位车辆和驾驶员。仅可回复、受理本单位待确认的拉水申请，派车须验证同中心承运、在线车辆、驾驶员和有效期 |
| 分局 | 审批员、核查员、复核员 | 仅本辖区企业、业务记录和工单，按岗位分别办理。辖区取在用岗位的 `zone`，写入时复核原记录和关联对象 |
| 产业中心 | 运维员 | 按现有授权查看全市运行情况并维护平台，不返回账号清单和企业留言 |
| 产业中心 | 原平台调度员 | 仅 `type=platform`、所属机构为园区监管中心且无 `companyId` 的调度员保留原跨单位调度范围 |

演示管理员仍可跨岗位联调。构建后可运行 `node scripts/verify-lab.mjs --ports` 和 `node scripts/verify-lab.mjs --ports --dongguan`，分别在两套独立临时库中验证新旧账号、分局隔离和处置单位派车。

## 一次审批

先登录有审批权限的账号并读取快照，确认批次处于待审批状态，按当时的版本号和当前身份构造请求。以下编号与版本仅用于说明字段，不能作为固定配置。

```json
{
  "version": 1,
  "account": "demo00",
  "role": "演示管理员",
  "action": "approve",
  "key": "batches",
  "id": "PC-2612-072",
  "fields": { "note": "已核对演示材料" }
}
```

命令采用 application/json，整个请求体上限为 1,500,000 字节。演示附件只允许 PNG、JPEG、PDF，解码后单件不超过 1 MiB。批次计量单位为吨，日期格式为 YYYY-MM-DD，缺少的计量值保留 null。动作清单见[服务说明](../../backend/README.md)。

| HTTP 状态 | 处理方式 |
| --- | --- |
| 400 | 检查字段、数量、状态及必填说明，保留原表单 |
| 401 | 登录失败、会话缺失或失效。重新核对身份后再办理 |
| 429 | 同一账号在一分钟内多次验证失败，稍后再试 |
| 403 | 检查本机来源、账号是否启用和岗位是否允许办理 |
| 404 | 核对记录、附件或接口路径 |
| 409 | 版本过期或重复数据。刷新后重新核对，再由用户确认办理 |
| 413、415 | 调整文件大小或内容类型 |
| 500 | 保留现场并核实提交结果，避免重复写入 |

过期版本示例

```json
{"code":"CONFLICT","message":"记录已更新，请刷新后重新核对再提交","data":null}
```

请求中可省略 account 与 role。服务端从会话解析身份，提交的账号和岗位仅用于一致性校验。企业及员工无法通过更改请求字段取得额外权限。


## 全链批次号

`batches` 及 `dossiers` 中的 `pickup` 含 `batchNo`、`batchHash`（批次号 UTF-8 字节的 SHA-256）、可选 `batchPending` 和 `previousBatchNos`。发号时压缩企业编号和原单流水中的连字符。废水代码按启用的零散工业废水档案名称或类别唯一匹配。展示字段 `batchLinks` 为关联类型到可见编号数组的映射。内嵌步骤使用 YY、PCD、JL、RK 等前缀定位，计量后缀 01 表示收运，02 表示接收。写操作继续使用原业务 id。

`POST /api/v1/action` 的 `linkRecords` 仅允许处置员或演示管理员对已接收的收水联单、已签收或已处置的产废批次办理。fields 包含必填的 `note` 和至少一个新编号。可登记 `inboundNo`、`settlementNo`。每个新编号最多 100 字，不可覆盖。结算须有处置凭证，收水联单还须确认对账。回执通过相应的处置流程登记。处置凭证跨两类业务查重，作废回执不得复用。登记和日志同事务提交，不改变业务状态。

保存企业或废水代码档案时，符合条件的临时段与档案在同一事务更新，保留曾用号、重新计算摘要并记录操作。旧号和旧号摘要可用于 `GET /api/v1/trace?ref=...`。已确认字段不随以后的档案更改而变化。

## 三层可信校验

`GET /api/v1/state` 的产废批次和收水联单，以及单批 `GET /api/v1/trace` 的 `batch` 返回只读的 `trust`，包含总状态 `status` 和 `layers`。每层返回 `name`、`status`、`passed`、`total`、`items`。明细包含名称 `name`、关联流程节点简称 `stage`、状态 `status` 和依据 `detail`。

状态按待复核、待补证、待接入、已核验的顺序汇总。不适用项不参与统计。仅使用当前账号可见的档案、读数、联单与工单。校验结果不改变业务状态、原有的 `evidence.closed` 和预警规则。设备或证件无法核对时提示补证。现场视频、逐环节哈希链、可信时间戳和多方存证尚未接入。没有新增外部调用。

## 收运调度命令

以下命令共用 `POST /api/v1/action`，集合为 `batches`，由调度员或演示管理员执行。沿用账号校验、快照版本和事务机制。

| action | id 和 fields | 校验与结果 |
| --- | --- | --- |
| `setRoute` | 批次编号，`metric` 为 `km` 或 `mins` | 待派车记录策略，已派车重算同车路线。任一站到达或在途后禁止切换 |
| `adoptPlan` | 空 id，`ids` 批次编号数组、`metric`、`previewModel`、`note` 和预演时使用的 `plate`、`ordered`、`weights` | 调度员按快照版本在写事务内重算并采纳完整方案，保存计划与派车快照 |
| `collect` | 批次 id、kind、source、recordId、at 和相应证据 | 追加试剂、监测、计量、定位、账实或确认记录，按来源与源编号去重 |
| `assignMany` | 空 id，`assignments` 为对象数组，每项有 `id`、`plate`、`driver` 和 `metric` | 仅接收非空、不重复的待派车清单。逐条核对资质、在途冲突、同车策略和累计载重，写入派车事件与日志，整体成功只增加一个版本 |
| `reassign` | 已派车批次编号，`plate`、`driver` 和 `note` | 原车与新车必须不同。重新校验车辆和驾驶员，记录改派原因与原、新车牌，按原站序重算原车剩余路线，任一环节失败全部回滚 |

手工选车时，调度员或演示管理员使用 `GET /api/v1/models/dispatch?manual=true&ids=PC-2612-082`。只接受一笔待派车或已派车任务，已派车时排除原车。响应给出 `id`、`version`、`model`、`recommended`、逐车完整核验的 `choices[车牌]` 和 `excluded[车牌]`。每个可行车次带 `order`、`eta`、`nodes`、`metric`、`km`、`mins` 和 `service`。手工派车或改派沿用原命令，携带 `previewModel`、`metric` 和原因，按版本在事务内复核。

新派车批次的 `tripId` 在同车加单、更新站序时保持不变，改派批次采用新车的车次编号。对有权查看执行情况的岗位，活动任务返回 `tripStarted`、`tripWait` 及计划存在时的 `stopNumber`、`stopCount` 和 `eta`。等待原因可为待前站离开、待司机离开、待同车取运完成或空字符串。司机和处置员无需读取整车配载明细。整车累计签收超核载时记录高风险工单，按车次去重，实测量保留。

新演示库直接使用粤牌。旧演示库由仓储适配器按预置车辆编号与原车牌双重匹配映射，遇到已有同名粤牌时跳过。业务和读接口使用映射后的车牌，保留原库关联键与既有审计文本。

### 预演、确认与审计

`GET /api/v1/models/dispatch` 只读。仅使用当前会话可见的数据。预演选择变化时须重新请求。确认派车须携带预演版本、当前账号与岗位，服务端重新计算，忽略客户端的可行性、分数、载重和路径。

| 参数 | 查询与确认约定 |
| --- | --- |
| `ids` | 1 至 40 个不重复的待派车批次。GET 使用逗号分隔，确认传字符串数组 |
| `plate` | 可选。空值自动配车，指定车牌后全部选中批次须能同车执行 |
| `ordered` | 默认 `false`。为 `true` 时每辆车按 `ids` 的相对顺序执行新增任务，同车已有任务在前 |
| `weights` | 逗号分隔的五个非负整数，合计 100，依次为距离、时间窗口、利用率、成本、路线风险。默认 `25,25,20,15,15` |
| `metric` | 仅确认时传入，依次为 `km`（A）、`mins`（B）、`balanced`（C） |

查询返回 `version`、`model`、参数回显、`candidates[].plates` 单批候选、`excluded[批次编号][车牌]` 排除依据以及 `vehicles[]` 的车牌、剩余吨数 `remainingT`、业务日已计工时分钟 `driverMinutes` 和是否执行中 `busy`。有单批候选仍可能整组不可行。预约失效保留其他任务的候选。不可见的编号返回 404，非待派车返回 409。

`plans` 固定按 A、B、C 返回。每项含 `feasible`、`limited`、`km`、`mins`（车次分钟之和）、`finish`、`finishAt`（含日期的最晚预计完成时间）、`utilizationPct`、`score`、`scores`（五项得分）、`reasons`、`checks` 和 `groups`。各车次的 `order` 包含同车已有任务，`added` 仅含本次新增任务。预计到达 `eta` 与 `order` 一一对应。地图读取 `nodes` 和 `routeMetric`，底层道路策略维持 `km` 或 `mins`。C 按权重从两套路网搜索到的完整配载中选取综合方案，结果可与 A 或 B 相同。成本和路线风险为模拟指数，不代表报价或实际道路限制。

`checks` 逐项提供 `key`、`label`、`hard`、`status` 和 `detail`。车辆与驾驶员资质、同车累计运力、危废代码、预约窗口和司机工时独立校验。未通过的方案无得分、无可执行车次，确认返回 409 和拦截原因。每批取运至少预留 10 分钟，有足够同类作业样本时按历史中位数向上取整。至处置点行程另计。按预约日模拟 480 分钟司机班次，已签收的同车次只计一次，历史车次无计划时使用预约窗口估算。司机跨车占用、跨日完工均阻止确认。真实工时数据及限行区域待接入，路线限制以软约束提示复核。单批派车、改派、批量指定与已派车路线调整也在服务端检查工时及时间窗口。

新写入的批次 `events` 和对应 `logs` 保留操作账号、岗位、服务器时间 `time`、业务日 `businessDay`、内容、`beforeStatus`、`afterStatus`、`abnormal`（操作时存在未办结关联工单）。旧记录缺失的字段不回填。申报量、交接量、签收量分别保存为 `amount`、`handover`、`received`，按吨校验，计量凭据记录原始数值、单位和来源。

## 单据与节点

`POST /api/v1/action` 仍使用原命令信封。业务日取快照 today，操作时间由服务端记录。所有动作验证启用账号、岗位、快照版本与原记录状态。演示管理员可跨岗位操作。

| key 和 action | 字段与约束 |
| --- | --- |
| dossiers · save | 新建传空 id 和 kind。filing 企业资料、agreement 合同、annual 年度计划、pickup 收水联单由企业经办人保存，只有草稿或退回记录可原号修改。annual.parent 指向有效合同，pickup.parent 指向通过审核的年度计划，同一主体按编号关联 |
| dossiers · submit / approve / reject | 企业提交，报备和计划由审批员审核，合同与收水由处置员确认。本中心调度员也可回复并受理拉水申请。退回需 note。收水确认需 carrier、plate、driver、licence |
| dossiers · cancel / closeContract / retain | 企业提供 note 申请合同注销，处置员确认或保留。有待转移或转移中的联单时不能确认注销 |
| dossiers · acceptPickup / arrivePickup | 获派驾驶员依次确认接单、到达，记录 acceptedAt 和 arrivedAt。未到作业日不可确认到达。可传 note |
| dossiers · verifyPickup | 获派驾驶员到达后提交 actualType（须与 waterType 一致）、actualDay、actual（吨，大于零，至多三位小数）、sourceLabel。服务端记录 verifiedType、verifiedDay、verifiedAmount、verifiedSource、verifiedBy 和 verifiedAt。不允许重复核验。核验后才可上传用途为“现场影像”的图片 |
| dossiers · collect | 驾驶员上传现场影像后确认收水。新版允许 fields 为空，若传入上述四个计量字段中的任意一项，须与核验值一致。历史单仍需传入四项。分别保存 collectType、collectDay、collected 和 collectSource |
| dossiers · receive | 处置员提交实际接收的 actualType、actualDay、actual 和 sourceLabel，记录 receiveType、receiveDay、received 和 receiveSource。接收类别须与收运一致。收运和接收量差产生工单，未核清时不得对账 |
| dossiers · save / upload | monthly 企业储水能耗、outlet 中心处理排放按单位和月份唯一。quality 按企业、报告和指标登记。project 按 source 点位新增版本。weekly 按点位保留建议、样本说明及决定，调整或拒绝需理由。佐证复用附件类型和大小限制 |
| batches · book / rebook | 企业经办人或调度员预约传 slot、destination，可填 packages 正整数和 volume（m³）。同日时段至少 10 分钟，保存为 YYYY-MM-DD HH:mm–HH:mm。待派车可用 rebook 完整替换预约，需 note，省略的可选量将清空。日期变更时重算周计划关联 |
| batches · driverNode / handover / receive | 驾驶员接单，前站离开后可到达。到达后才能交接，转在途后登记离开。异常需 note，不推进状态。改派清除当前反馈节点，保留历史。处置员在整车取运完成后逐批签收。仅历史无车次且无反馈的在途批次兼容直接签收 |
| batches · handover / receive / correct / link | weightSource 为过磅单或联单，兼容旧请求缺省为未登记。link 可登记 manifestStatus 及 manifestWeight（吨），不发送外部请求 |
| vehicles · save | volume 为可选正数容积，availableFrom 和 availableTo 为同日 HH:mm 成对时段。已填体积的任务要求车辆登记容积，派车需满足载重、可用时段和已登记累计体积。历史缺值不反推 |


### 模型依据与人工调整

`/models/dispatch` 的 candidates[].serviceEstimate 与 groups[].serviceBreakdown 按批返回时长 minutes、同类分组 scene、样本数 samples、来源 source 和依据 basis。方案和车组的 service、drivingMinutes 分别表示现场和行驶分钟。新确认请求传 previewModel，版本变化返回 409。指定车辆、顺序、调整权重以及新入口改选非推荐策略时，服务端要求 note。仅含 ids 和 metric 的历史入口保留兼容。手动派车与改派需说明理由。dispatchDecision.review 保存推荐与实际选择、差异和原因，reviews 保存历史，受限岗位继续脱敏。
