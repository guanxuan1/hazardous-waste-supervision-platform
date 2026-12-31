# HTTP API v1

## 司机移动端

- `POST /api/v1/account/sms` 的 `purpose=driver` 接收 `name`、`company`、`phone`，返回模拟短信的 `ticket`、`code`、`seconds` 和 `simulated`。验证码 5 分钟有效，校验后作废。凭证与姓名、单位、手机号和用途绑定，保存在服务进程内。模拟短信不会授予账号权限。
- `POST /api/v1/account/driver-login` 提交上述三项身份信息、`ticket`、`code`、`account` 和 `password`。本机司机窗口可将相同的验证码和身份字段提交给 `account/workspace-login`，沿用窗口绑定。平台已绑定员工手机号时还须一致。原账号密码登录和一键登录保持可用。
- `GET /api/v1/state?d1=true` 中，司机以本人 `people[].id` 送审。向 `POST /api/v1/driver/qualification` 发送标准命令，携带 `version`、`key=people`、`id`、`action=submitDriverQualification`。字段为 `identityNo`、`licenseName`、`licenseNo`、`vehicleType`、`issued`、`licenseStart`、`longTerm`（是或否）、`licenseEnd`（长期有效时免填）、`certificateNo`、`category`、`certificateStart`、`certificateEnd` 和三张图片 `licenseFront`、`licenseBack`、`certificate`。每张图片传 `{name,dataURL}`，限 PNG、JPEG，单张不超过 1 MiB。只使用虚构证件。
- 司机与有权限的审核员通过 `people[].driverReview` 取得送审编号 `id`、状态、有效期、提交时间及审核结果。待审时，辖区审批员或平台管理员通过 `GET /api/v1/driver/qualification/{personId}/{applicationId}` 核对原件。通过 `POST /api/v1/action?d1=true` 提交 `key=people`、人员 `id`、当前 `version`、`action=reviewDriverQualification`，字段为 `applicationId`、`decision`（通过审核或退回补正）、`note`，通过须 `checked=true`。审核通过按两证较早到期日更新档案，保留原启停状态。退回后可重新提交，旧审核号失效。
- 首次升级时通过 `CREATE TABLE IF NOT EXISTS driver_applications` 建立原件表。原件和个人证件号码保存在本地 SQLite，普通快照不返回。送审、人员摘要和版本同一事务提交。旧版回退时保留新增表和原有数据，恢复到升级前状态需使用升级前的整库备份。此本机开发环境未接入外部短信、证件 OCR 或生产级证件保管服务。
- `dossiers` 的 `arrivePickup`、`factoryArrival` 可提交 `position: {latitude, longitude}`（数值，WGS84）、`match`（地点相符或地点不符）和 `exception`。缺定位时由司机人工核对，地点不符须填异常说明。服务端将到站登记写入 `siteCheckIn`，到厂登记按车次写入各站 `factoryCheckIn`。司机和有运输管理权限的岗位可查看，企业核量和处置接收无需读取坐标。老客户端可继续仅提交到站操作或到厂清单。
- 东莞本机默认五端启用时，按 `demo_fixture.driver-pickup-v1` 标记只补入一次王磊的待接单联单。使用样本年度计划与正常派车校验。已有专用员工绑定、非东莞环境或未启用本机协作的实例不补单。预约冲突、计划或资质失效时事务回滚，启动仍可继续。

## D-1 工作台请求

- 工作台使用 `GET /api/v1/state?d1=true` 和 `POST /api/v1/action?d1=true`。参数指定返回视图。登录、数据范围、岗位授权、命令校验与版本冲突均由服务端独立处理。
- 返回原快照结构。授权后筛选废水单据及关联预警。旧危废批次、废物、试剂、旧合同和独立报告等集合返回空数组。站点及车辆不回传旧危废代码。废水合同和消息取自业务单及其事件。省略演练标记和旧调度模型，实验室预测行为空。无参数时保留历史接口兼容性。
- 本机东莞演示中，`GET /api/v1/account/zones` 返回唯一选项东莞市，`desk3.localhost` 的 `POST /api/v1/account/workspace-login` 默认使用原始审批账号 `demo02`。改密后仍校验实际密码。新注册按东莞市收件，存量认领保留档案编号和原属地，审批前再次核验。
- D-1 快照的可选字段 `demoJurisdiction` 仅供东莞演示界面展示统一辖区。审批、核查、复核样本的 `current.zone` 显示东莞市。业务记录的 `zone` 仍为原值。普通环境、其他属地岗位不使用该标志，不能通过请求参数获得权限。
- 司机移动端与工作台使用相同的 D-1 请求。司机一键登录由本机窗口的服务端绑定决定，已有其他身份返回 409，用户选择退出后再登录。司机表单打开前重读版本，提交冲突后由本人重新核对。本机演示的有效调度员只有在司机档案、单位、有效期和可见的在线车辆唯一匹配时才获得 `demoDriverPlate`。专用调度还须命中授权车牌。该字段只提示车辆，派车时须选择可行车次并确认，服务端照常验证权限、单位、排班、载重与版本。
- 废水命令的资源名为 `dossiers`。收运申请按年度计划选择一个批准类别。受理后生成 `manifestNo`。调度使用 `dispatchPickup` 按车和车次派单，服务端记录 `tripNo` 和 `stopIndex`。同车多单由司机按站执行。
- 收运核查未通过时用 `returnPickup` 提交 `note` 退回补正。保留 `firstSubmittedAt` 和 `firstSubmittedDay`，补正沿用原单。旧单 `legacyPickup` 由服务端识别。证据状态从有权查看的原单派生，附件可见性独立核对。
- `dispatchPickup` 检查工作日、排班区间、司机和车辆时段冲突。已登记车辆容积时必填本站预计体积 `estimatedVolume`（m³）和依据 `volumeSource`。合计不可超罐容。未登记时不传这两项，返回 `volumeChecked=false`。
- 驾驶员通过 `reportTransport` 提交当前联单的 `type`、`day`、`time`、`location` 和 `note`。产业中心凭 `canManageTransport` 显示入口，`reviewTransport` 提交 `incidentId`、`decision` 和 `note`。服务端核对岗位和关联原单，处理方式限核实办结或转环境局核查。交接异议转交后由核查员和复核员分别处理，`handoverReview` 为待中心办结时对账仍被阻止。
- 现场核量记录类别、日期、本站吨数和计量来源。企业通过 `confirmHandover` 或 `disputeHandover` 表达意见。整车接收使用 `receive` 提交 `plate`、`manifestIds`、`actualDay`、`actual`、`sourceLabel`。清单完整后，同车各单共用 `receiveId`、`received` 和接收日期。
- `waterReceipt` 登记处理量、日期、排放情况及去向。上传处置凭证后为该次接收出具回执。各单按本站实测量发起和确认对账。异议和核实分别使用 `disputeBill` 与 `reviewBill`。

- 网格巡查使用环境局入口。辖区监管可读 `gridOfficers`。巡查按 `gridAssign / gridReport / gridSubmit / gridReturn / gridDecide` 派发、上报、回传、退回和研判。网格员仅能访问本人责任网格内自己上报或获派的记录。
- `saveQuarter` 以企业和 `lineNo` 去重。消耗千克数除以 1000 再乘有效上下限。原号重算保留历史。
- 新联单按 `checkSite → preWeigh → startPumping → verifyPickup` 核验。本站确认后 `departPickup` 离站，`factoryArrival` 到厂，`matchTransfer` 复查差异。接收后 `startProcessing` 开工。旧联单保留原证据和补录入口。
- `batchReconcile` 提交 1 至 300 个 `items`，每项携带 `id, receipt, collected, cycle`。服务端逐项复查，重复选择、越权或全部失效时拒绝。仅此命令允许整批版本已变化时按原子项检查。企业对每张单独执行 `settle` 或 `disputeBill`。
- `readNotice` 使用当前业务事件数 `count` 记录本人进度。模型注册表仅展示 `scope=D-1` 的登记项。工作台快照移除水表、用水采样和旧储水预测，保留相关计量、视频和定位设备。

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

使用 `POST /api/v1/action`，传当前 version、key 为 dossiers、原单 id、action 与 fields。新增时 id 为空，申请类 kind 为 filing、change、agreement、annual、pickup、quality、supplement 或 closure。修改关联单据用 parent。按材料用途 upload，草稿移除用 deleteFile。submit、withdraw、approve、reject 对应提交、撤回、批准、退回。回执及版本保存在 submissionReceipt 与 submissions。

拉水依次使用 `requestCheck`、`classify`、`verifyPermit`、`submit`，支持 `remind`。D-1 车次派车使用 `pickupFlowVersion=3` 和 `meteringVersion=1`。驾驶员接单并确认到达后，`checkSite`、`startPumping` 各提交 `{"measurementMode":"net"}`。`verifyPickup` 提交 `{"measurementMode":"net","actual":1.9}`，净重以吨计，大于零且最多三位小数。站点、类别、车辆、日期、驾驶员由服务端据原单和会话核对。执行站序、作业状态、年度额度、车辆载重及辅助计量比对。来源标注“驾驶员申报本站净重”。不生成地磅凭证或整车重量。

核验后尚未计入已收运量。现场影像、企业核量和必要复核完成后，`collect` 将原核验值记为已收运量，进入“转移中”。`factoryArrival` 按车次自动带入移交清单。历史有前称的已开泵任务可直接登记净重，保留历史证据。开泵前存在失效前称时，先重新核站。原地磅差值路径保持同车、同秤及前后称校验。

处置员 `receive` 独立复核接收，`waterReceipt` 登记实际处理量与回执，上传处置凭证后 `reconcile` 发起对账，企业 `settle` 确认。已派车但未标记新流程版本的历史联单仍在上传现场影像后通过 `collect` 提交同样的净重字段。旧联单没有 `pickupStage` 时无需补录接单和到达。检测报告使用 indicators 数组，核对 cmaChecked 后返回 filingReceipt。演示日历默认周一至周五，JVM 属性 waste.water.holidays 和 waste.water.workdays 可指定假日和补班日期。

### 企业废水单据扩展

- `filing/change` 可填成对的 longitude、latitude、products、industry 及 waterTypes[].category、remark。企业编号和状态取自授权档案。月度储水和直接排放继续用 `monthly/outlet`，企业仅能填本单位。
- 处置企业以空 id 调用 `publishWaterTemplate`，传 company、templateTitle、terms、effectiveDay。companies[].waterTemplate 返回最新生效版本。保存 agreement 时可传 templateVersion，版本冲突返回 409。contractTemplate 保存选定版本，reference 为合同业务号。
- `annual.planLines[]` 接收 waterType、amount、monthAmount、pollutants。每合同每年一张送审单，类别不能重复。批复量 limit、签订量 contractAmount、overLimit、overContract 和合计由后端计算。旧单行仍可读取。pickup 传 parent 和 waterType，服务端解析 planLineId 与 planAmount。重量单位为吨，签约量最多四位小数，计划及实测最多三位。
- 通过后返回 paperNo、paperVersion、issuedAt。合同与联单备案使用 filingOffice、filingReceipt、filedAt。缺辖区显示 filingProblem。已签发原单可调用 `retryWaterFiling` 核对，已有回执按原号、原时间返回。未对接外部监管系统。
- 派车可填 driverPhone。收运可登记 driverBasis，接收可登记 receiverPhone、supervisor、treatmentMethod。企业对已收运、未结账的 pickup 调用 `confirmHandover` 或 `disputeHandover`，必填 handoverAgent 和 note。重复核对返回 409。保留 paperHistory，异议关联 handoverAlert。账号操作记录仅作交接依据。
- `supplement` 必填 subject、occurredDay、measures、note，可选 linkedPickup。企业主申请 `closure` 填 note，属地 approve 必填核定依据 note。有未结业务返回 409。注销和历史保留在同一事务内完成。演示管理员保留原有管理权限。
- `quality` 可选 linkedPickup，只允许本企业已提交的原单。指标 reading 大于同单位人工对照值 limit 时返回 reviewFlags、reviewAlert。缺单位或未填任何实测时退回。此项不代替法定鉴别。
- 批量提交逐条调用 submit。成功沿用返回的 version，失败保留草稿，账号切换、版本变化或结果不确定时停止。导出仅覆盖当前授权及筛选范围。

## 已建档账号

所有写请求只接收同源 JSON。账号接口请求体上限通常为 8192 字节。入驻和补正的 `/account/register`、`/account/progress` 为 2,810,000 字节，单个原件限 1 MiB。账号资料响应的 data 包含 `user`、`employees` 和 `roles`。用户字段为 id、type、account、name、phone、role、companyId、company、zone、initial。type 取 company、employee 或 platform，initial 表示仍使用初始密码。访客 user 为 null。账号资料不包含口令或摘要。

`demoLogins` 为四个固定演示账号的编号到中文登录账号的映射，默认空对象。本机东莞演示仅列通过样本校验的 demo01、demo05、demo02、demo08。普通登录不展示端选择，也不调用 `demo-pin`。登录请求的 `account` 接受原编号、对应端名或有效的原中文岗位名，同一岗位共用登录次数限制。返回的 `user.account` 保留原编号。自设密码、企业和员工账号沿用原有校验。

`workspaceHosts` 独立列出可一键登录的主机。默认东莞新库的 desk1 至 desk4 依次绑定 demo01、demo05、demo02、demo03，司机页面可用时 driver 绑定 demo04。调度员和驾驶员使用本机临时口令在服务端登录，`demo-pin` 不返回这两个口令。改密、停用或变更原始岗位后，对应的调度或司机快捷入口失效。已有专用员工配置的库保留原映射。

| 路径 | 作用和字段 |
| --- | --- |
| GET `/api/v1/account` | 获取个人资料。企业主可查看可分配岗位，改初始密码后还可读取所属员工列表 |
| POST `/api/v1/account/workspace-login` | 仅东莞本机演示，同源 Origin。传 `{}` 按 Host 登录预置岗位，同一账号复用原会话，其他已登录账号返回 409。仅限 `desk3.localhost` 已登录的环境局演示身份传 `{"position":"grid"}` 切换到网格员或传 `{"position":"regulator"}` 返回监管员。切换时服务端重建当前会话，返回新身份资料，不下发密码。未开放返回 403。账号资料 `workspaceHosts` 只列出已配置窗口 |
| POST `/api/v1/account/demo-pin` | 仅本机东莞演示启用，要求同源 Origin。`account` 传四个演示端之一的中文全名。仅当原样本仍启用且固定示例密码可登录时返回对应 8 位数字字符串。自定义为其他密码、传原编号、岗位名、短名或未匹配的名称均返回 null。未开放演示登录时返回 403。响应禁止缓存，不创建会话 |
| POST `/api/v1/account/login` | account、password。企业首次凭档案名称和档案联系电话登录。东莞本机演示支持四个固定样本、岗位短名及旧名，按原编号校验并限流。其他平台岗位由本机管理员分发独立临时口令 |
| POST `/api/v1/account/logout` | 提交空对象，注销会话并清除 Cookie |
| POST `/api/v1/account/update` | currentPassword 必填。password 为新密码，account 仅企业主可改，至少修改一项。初次更名必须同时修改初始密码 |
| POST `/api/v1/account/employees` | 仅已改密的企业主。name、phone、password、role，account 默认取电话数字。所属企业取会话，禁止跨单位或授予其他岗位。产废企业可添加企业经办人，处置单位可添加处置员、驾驶员和调度员 |

新密码为 8–72 个字符，不能与联系电话相同。联系电话支持 7–16 位数字及常用分隔符。登录后使用 HttpOnly、SameSite=Strict 的 `WASTE_SESSION` Cookie，作用路径为 `/`，有效期最长 8 小时。账号变更重新签发会话，其他会话失效。服务重启清空会话。

本机多开限定为同一服务端口的 `desk1.localhost` 至 `desk4.localhost` 和 `driver.localhost`，沿用原本机入口和同源校验。旧窗口 5 和 6 返回 403。会话 Cookie 只属于签发它的主机。编号不参与授权，同编号标签页共享登录与退出。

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
| 环境局 | 审批员、核查员、复核员 | 限授权辖区内的企业、业务记录和工单，审批、核查与复核分岗办理。原单 `zone` 不随操作员变更。保留草稿、附件、字段脱敏和岗位限制，密码找回仍由属地审批员核验 |
| 产业中心 | 运维员 | 按现有授权查看全市运行情况并维护平台，不返回账号清单和企业留言 |
| 产业中心 | 原平台调度员 | 仅 `type=platform`、所属机构为园区监管中心且无 `companyId` 的调度员保留原跨单位调度范围 |

演示管理员仍可跨岗位联调。构建后可运行 `node scripts/verify-lab.mjs --ports` 和 `node scripts/verify-lab.mjs --ports --dongguan`，分别在两套独立临时库中验证新旧账号、分局全市办理和处置单位派车。

默认本机东莞新库的产业中心窗口登录平台调度员 `demo03`，按自身岗位处理待调度联单，沿用原有调度权限。此模式无需额外生成 `canDispatch` 或 `dispatchPlates`，运维员的权限保持原状。

在已配置专用员工的东莞本机演示中，产业中心端使用原 `demo08` 身份提交。已绑定调度岗位时，快照以 `canDispatch` 标识可调度的批次与拉水申请，以 `dispatchPlates` 列出该岗位车辆。仅授权接收单位范围内的派车、改派、预演与计划确认、路线和预约调整、拉水排期与受理使用调度权限。请求中的账号和角色先核对当前登录者，事务中同时验证调度员及原操作人。调度事件保留岗位账号并以 `operatorAccount` 登记原操作人。其他操作沿用原权限。调度凭据失效后重新登录前不能继续调度。

东莞本机的 `driver.localhost` 与四个工作台分别使用独立会话。司机移动端使用同一组登录、状态和业务命令接口。PC 任务依次使用 `driverNode`、`upload`、`handover` 和 `collect`（司机本人确认）。状态变化后须重新读取最新版本。司机无签收、处置、对账权限。

## 东莞本机 PC 模拟命令

`GET /api/v1/state` 和 `POST /api/v1/action` 的快照返回 `demoPc` 和 `demoDriverPlate`。后者仅表示绑定调度岗、同中心移动端司机与授权在线车辆唯一匹配时的建议，派车仍需模型与服务端校验。仅本机东莞演示模式启用下表动作，关闭时返回 403。客户端传递同名开关无效。司机及运维的待交接、在途任务还按点位返回 `canSimulateCollection`。不可模拟时保留手工采集。所有命令沿用 `key=batches`、当前版本和原有会话，除新增外均要求批次号。一次组合成功仅增加一个版本，任何子步骤失败均回滚。

| action | 岗位及请求字段 | 服务端结果 |
| --- | --- | --- |
| `demoDeclare` | 企业经办人提交原申报字段、`destination`、`slot` | 新建 `demoBatch`，生成 LD-SIM 编号与待生效的 `demoBooking`，登记可确定的模拟监测、试剂分摊。 |
| `demoReview` | 审批员核对 `objectClass,route,note,destination,slot,scope,expiry,permitBasis` | 仅“申请核定”的新模拟申报可合办。定性、批准、按企业原意向生效、模拟资质核验分别留痕。 |
| `demoHandover` | 已到达的本车司机核对 `handover`（吨） | 缺现场图时生成占位图，办理交接并采集五源。离场另行确认。 |
| `demoCollect` | 已经交接且在途的授权司机或运维员，空字段对象 | 手工或模拟交接后按本次任务补缺测项，不接收外部传入的设备、读数、定位或代办身份。重复采集或无可补项返回 409。 |
| `demoReceive` | 接收单位处置员核对 `received`（吨） | 根据当前车次和离场状态办理模拟过磅签收，偏差仍按原规则核验。 |
| `demoDispose` | 处置员确认 `disposed,method,receipt,manifest` | 仅 LD-SIM 联单和 HZ-SIM 回执。全量处置、生成模拟处置凭证、回填联单和本人确认同事务完成。 |
| `demoConfirm` | 当事方确认当前 `manifest,receipt` | 本人身份取自会话，按联单修订号及回执去重。仅产废方全量转出且无库存证据时附带模拟批次台账。 |

`demoCollect` 可用于本机东莞样本点位的手工在途任务，其余组合操作仅服务新建的模拟申报。模拟读数与附件带 `simulated=true`。称重为吨，液位差和流量为立方米，模拟密度 1000 kg/m³，各自独立设备号。三类重量标准不确定度 0.001 吨，定位 5 米，时长 1 分钟。定位为交接时刻的模拟起点，作业分钟数取派车站点估时，缺失按演练最短作业时长。对账沿用 `reconcile` 与 `settle`，不对外支付。手工办理和 YW 流程不依赖此组命令。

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
