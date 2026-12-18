# HTTP API v1

当前服务用于本机虚构样本演示。所有 JSON 接口返回 `{code, message, data}`，成功时 code 为字符串 `"0"`。前端仅在状态码、信封和数据结构同时符合约定后使用结果。

| 方法和路径 | 调用场景 | 成功结果 |
| --- | --- | --- |
| GET `/api/v1/health` | 启动检查 | data 包含应用名和本机实例标识 |
| GET `/api/v1/state` | 读取工作区、刷新 | data 包含 version、today、current、data、forecast。current 为当前账号或 null，内层 data 为按范围过滤的 19 类集合 |
| GET `/api/v1/models/forecast` | 周预测 | 与同一版本工作区的 forecast 一致，含可见点位、参考样本及回测 |
| GET `/api/v1/models/dispatch?ids=…` | 批量派车、沙盘 | 候选、排除原因和两种策略的配载结果 |
| GET `/api/v1/trace?ref=…` | 反查批次 | 12 个节点、核对结果、工单和可见的决定记录。参见[模型接口](lab-api.md) |
| POST `/api/v1/action` | 保存、删除、审批或办理环节 | 新的授权范围内工作区快照。失败时原事务回滚 |
| GET `/api/v1/file/{id}` | 读取凭证 | 成功返回二进制及下载文件名，失败返回 JSON |

## 账户与会话

所有写请求只接收同源 JSON。账号接口请求体上限 8192 字节。成功响应的 data 包含 `user`、`employees` 和 `roles`。用户字段为 id、type、account、name、phone、role、companyId、company、zone、initial。type 取 company、employee 或 platform，initial 表示仍使用初始密码。访客 user 为 null。服务端不返回口令或摘要。

| 路径 | 作用和字段 |
| --- | --- |
| GET `/api/v1/account` | 获取个人资料。企业主可查看可分配岗位，改初始密码后还可读取所属员工列表 |
| POST `/api/v1/account/login` | account、password。企业首次凭档案名称和档案联系电话登录。原平台岗位由本机管理员分发独立临时口令 |
| POST `/api/v1/account/logout` | 提交空对象，注销会话并清除 Cookie |
| POST `/api/v1/account/update` | currentPassword 必填。password 为新密码，account 仅企业主可改，至少修改一项。初次更名必须同时修改初始密码 |
| POST `/api/v1/account/employees` | 仅已改密的企业主。name、phone、password、role，account 默认取电话数字。所属企业取会话，禁止跨单位或授予其他岗位。产废企业可添加企业经办人，处置单位可添加处置员和驾驶员 |

新密码为 8–72 个字符，不能与联系电话相同。联系电话支持 7–16 位数字及常用分隔符。登录后使用 HttpOnly、SameSite=Strict 的 `WASTE_SESSION` Cookie，有效期最长 8 小时。账号变更重新签发会话，其他会话失效。服务重启清空会话。

访客读取固定脱敏演示样本，禁止写入和下载凭证。登录后的企业、员工及对应平台岗位按单位和任务范围读取记录与附件。企业和人员档案的电话掩码仅可在编辑原记录时保留原值。新增企业需提供有效档案号码。外部权威认证未接入。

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


## 收运调度命令

以下命令共用 `POST /api/v1/action`，集合为 `batches`，由调度员或演示管理员执行。沿用账号校验、快照版本和事务机制。

| action | id 和 fields | 校验与结果 |
| --- | --- | --- |
| `setRoute` | 批次编号，`metric` 为 `km` 或 `mins` | 待派车或已派车可操作。写入本批次 `routeMetric` 并记录选择，不推进流程 |
| `adoptPlan` | 空 id，ids 批次编号数组和 metric | 调度员按批次版本在事务内重算并采纳完整方案，保存计划与派车快照 |
| `collect` | 批次 id、kind、source、recordId、at 和相应证据 | 追加试剂、监测、计量、定位、账实或确认记录，按来源与源编号去重 |
| `assignMany` | 空 id，`assignments` 为对象数组，每项有 `id`、`plate`、`driver` 和 `metric` | 仅接收非空、不重复的待派车清单。逐条核对资质、在途冲突、同车策略和累计载重，写入派车事件与日志，整体成功只增加一个版本 |
| `reassign` | 已派车批次编号，`plate`、`driver` 和 `note` | 原车与新车必须不同。重新校验车辆和驾驶员，记录改派原因与原、新车牌 |

新演示库直接使用粤牌。旧演示库由仓储适配器按预置车辆编号与原车牌双重匹配映射，遇到已有同名粤牌时跳过。业务和读接口使用映射后的车牌，保留原库关联键与既有审计文本。

## 单据与节点

`POST /api/v1/action` 仍使用原命令信封。业务日取快照 today，操作时间由服务端记录。所有动作验证启用账号、岗位、快照版本与原记录状态。演示管理员可跨岗位操作。

| key 和 action | 字段与约束 |
| --- | --- |
| dossiers · save | 新建传空 id 和 kind。filing 企业资料、agreement 合同、annual 年度计划、pickup 收水联单由企业经办人保存，只有草稿或退回记录可原号修改。annual.parent 指向有效合同，pickup.parent 指向通过审核的年度计划，同一主体按编号关联 |
| dossiers · submit / approve / reject | 企业提交，报备和计划由审批员审核，合同与收水由处置员确认。退回需 note。收水确认需 carrier、plate、driver、licence |
| dossiers · cancel / closeContract / retain | 企业提供 note 申请合同注销，处置员确认或保留。有待转移或转移中的联单时不能确认注销 |
| dossiers · collect / receive | 驾驶员和处置员依次提交 actualDay、actual（正数吨，至多三位小数）、sourceLabel。收运和接收量差产生工单 |
| dossiers · save / upload | monthly 企业储水能耗、outlet 中心处理排放按单位和月份唯一。quality 按企业、报告和指标登记。project 按 source 点位新增版本。weekly 按点位保留建议、样本说明及决定，调整或拒绝需理由。佐证复用附件类型和大小限制 |
| batches · book / driverNode | 预约可传 packages 正整数和 volume（m³）。驾驶员反馈 node，已派车可依次接单和到达，在途可离开，异常需 note。改派清除当前反馈节点，保留历史 |
| batches · handover / receive / correct / link | weightSource 为过磅单或联单，兼容旧请求缺省为未登记。link 可登记 manifestStatus 及 manifestWeight（吨），不发送外部请求 |
| vehicles · save | volume 为可选正数容积，availableFrom 和 availableTo 为同日 HH:mm 成对时段。已填体积的任务要求车辆登记容积，派车需满足载重、可用时段和已登记累计体积。历史缺值不反推 |
