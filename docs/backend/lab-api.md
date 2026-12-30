# 实验室危废模型 API v1

本机入口为 `http://127.0.0.1:18793/api/v1`。采用原有 [v1 信封与错误码](api-contracts.md)。只使用虚构数据。外部系统可用下列 JSON 格式联调本机适配器，生产认证、设备协议与地址仍需由接入方提供。

先通过 `POST /api/v1/account/login` 登录，后续同源请求使用 `WASTE_SESSION`。未登录请求业务接口返回 401。登录后按账号可见范围预测、试算和反查。企业、司机及处置岗位看不到跨企业拼车详情和其他点位的周计划样本。身份取自会话，请求体里的 account、role 只做一致性检查。

东莞本机五端演练使用 [PC 模拟命令](api-contracts.md#东莞本机-pc-模拟命令)。司机可在到达后一次确认交接并采集五源。已交接的在途任务可单独补采缺测项。模拟记录带 `simulated=true`，仍经下述时窗、单位、任务、源记录去重与质量核验。真实设备接入保留逐条采集接口。

## 只读查询

| 方法与相对路径 | 关键返回字段 |
| --- | --- |
| [GET /models/forecast](http://127.0.0.1:18793/api/v1/models/forecast) | version、asOf、model、rows、backtest。每点返回 history、days、week（吨）、peers、basis、support、qty、frequency、urgent、samples、reference 和 recommendation |
| [GET /models/dispatch?ids=PC-2612-073,PC-2612-074,PC-2612-075,PC-2612-076,PC-2612-081,PC-2612-082](http://127.0.0.1:18793/api/v1/models/dispatch?ids=PC-2612-073,PC-2612-074,PC-2612-075,PC-2612-076,PC-2612-081,PC-2612-082) | version、model、candidates、excluded 和 plans。每个方案有 feasible、limited、newVehicles、incrementalCost、km、mins 和 groups |
| [GET /trace?ref=GD-2612-038](http://127.0.0.1:18793/api/v1/trace?ref=GD-2612-038) | 按全链批次号、原单号、关联编号、企业名称、批次号或附件摘要精确查询。单批返回 version、batch 和 issues。产废批次另含 task、weeklyPlan、stages、checks、observations、closed，失效回执标出 invalidReference。多批返回 version 和 choices，按所选 batchNo 再查。无可见匹配返回 404 |
| [GET /state](http://127.0.0.1:18793/api/v1/state) | 写入前获取 version。forecast 与同版本同账号的预测接口一致，data 含可见的业务集合 |

配载的 `groups[].added` 只列本次新增批次，`order` 包含同车既有任务，`eta` 与其逐项对应。时间均为本地业务时间。站序包含模拟路网节点 `nodes`，重量 `loadT` 和 `capacityT` 按吨展示。A、B 的增量 `incrementalCost` 分别使用公里和分钟。C 的该字段为 null，三方案均可查看 `score`、`checks` 和 `reasons`。求解成功仍需人工确认。`feasible=false` 时不能采纳。`limited=true` 时可减少勾选后重算。

## 写入命令

统一调用 `POST /api/v1/action`，请求头为 `Content-Type: application/json`。示例版本仅适用于初始库对应步骤，调用时用最新查询版本。重复或冲突返回 409，先重新查询核对，禁止盲目重放。

### 1. 登记周计划决定

```json
{
  "version": 1, "account": "demo03", "role": "调度员",
  "action": "save", "key": "dossiers", "id": "",
  "fields": {"kind": "weekly", "source": "CD-2612-001", "decision": "采纳", "note": "已核对暂存余量和参考频次"}
}
```

decision 可填“采纳”“调整”“不采纳”。调整时填 rhythm，调整或不采纳均需 note。服务端按当前版本重算预测量、样本和建议频次，保存于周计划单据。批次首次关联后保留 weeklyPlanId，待派车改约变更日期时重新关联。计划不直接增加预约和运量。

### 2. 确认整套派车方案

```json
{
  "version": 2, "account": "demo03", "role": "调度员",
  "action": "adoptPlan", "key": "batches", "id": "",
  "fields": {
    "ids": ["PC-2612-073","PC-2612-074","PC-2612-075","PC-2612-076","PC-2612-081","PC-2612-082"],
    "metric": "km", "previewModel": "lab-load-2.2", "note": "已复核服务时长，选取里程策略"
  }
}
```

时间策略传 `mins`，综合策略传 `balanced`。已锁定车牌、指定执行顺序或调整评分权重时，确认命令须带上对应的 `plate`、`ordered` 和 `weights`。后端重算人员、载重、司机工时及站序，详见[预演、确认与审计](api-contracts.md#预演确认与审计)。预约 book 和车辆档案可选填 `volume`（m³），最多 3 位小数。车辆可用时段由 availableFrom、availableTo 指定。实验类型读取 kind=project 的 experiment。同车批次如果提供了体积，必须全部填写并提供车辆容积。

### 3. 登记来源证据

```json
{
  "version": 1, "account": "demo08", "role": "运维员",
  "action": "collect", "key": "batches", "id": "PC-2612-086",
  "fields": {
    "source": "FLOW-EXAMPLE-01", "recordId": "READ-086-1",
    "at": "2026-12-17 08:45:00", "kind": "flow",
    "task": "YS-PC-2612-086-legacy", "value": 2, "unit": "m3",
    "densityKgM3": 1000, "basis": "演示批次换算记录 EX-086",
    "online": true, "calibratedUntil": "2027-01-01", "stable": true, "pumpInterrupted": false,
    "uncertaintyT": 0.01, "uncertaintyBasis": "演示标定"
  }
}
```

`source + recordId` 是跨批次去重键。每条必填来源、源记录号、采集时间 at 和证据类型 kind。时间使用本机时区的 yyyy-MM-dd HH:mm:ss。采集时间不能晚于服务器时刻。历史样本使用原事件时间。新任务用 trace 返回的 task 和实际交接时间，禁止自行推导。监测与计量都提供 online 布尔值和 calibratedUntil 日期，已登记的设备还需与企业和点位相符。

| kind | 可办理岗位 | 补充字段与含义 |
| --- | --- | --- |
| reagent | 企业经办人 | reagentId、usageKg。按同企业、点位和业务日分摊，累计不超台账量。已有匹配规则时提供 coefficientId、coefficientVersion、industry、process、note。服务端从已发布参数取上下限，留存 coefficientSnapshot。历史单值只作台账估算 |
| monitor | 运维员、企业经办人 | levelPct 或 waterM3，保留批次点位快照 |
| scale | 驾驶员、运维员 | task、value、unit 为 kg 或 t，输入已扣皮净重 |
| level、flow | 驾驶员、运维员 | task、value、unit 为 m3，densityKgM3 和 basis。上游提供经标定的体积变化或累计流量差 |
| gps | 驾驶员、运维员 | task、lat、lon、drift，限交接至签收之间，只有定位无漂移时才作运输佐证 |
| duration | 驾驶员、运维员 | task、minutes、pumpInterrupted，作业时间只能佐证作业过程 |
| ledger | 企业经办人 | day、openingT、generatedT、treatedT、closingT，按同一批次业务日填入，转出取已登记的交接量 |
| confirm | 企业经办人、驾驶员、处置员 | party 为本方岗位，manifest、receipt 必须与当前版本相符，三方分别确认 |

演示管理员可模拟各岗位。计量与时长采用交接前后 30 分钟窗口，GPS 按交接至签收的运输时段核对。各来源需在线且校准有效。三类重量要求 stable=true，液位还需 postureOk=true，液位、流量和时长需 pumpInterrupted=false。每台设备按用途先取最新采集，再判断可信状态。每类重量使用独立设备，少于两类不计算极差。称重按吨折算，体积按 m³ × kg/m³ ÷ 1000 换算。定位和时长只作辅助证据。

三类重量具备正数 uncertaintyT 和 uncertaintyBasis 后，按独立标准不确定度逐对合成。扩展不确定度为覆盖因子乘两项标准不确定度的平方和开方，试运行默认覆盖因子 2。复核限值再乘风险与趋势调节系数，物理不确定度保持原值。任意一对超限或三源均偏离交接登记量时生成复核工单。三类有效重量未完成标定时仅用启用的 GZ-2612-002 试算，保留待补证状态。

`/state` 在授权投影后返回每个批次的 `evidence`，与 `/trace` 同口径，含 closed、complete、missing、openCases、validSources、conflict、calibrated 和 model。详细来源与比较见 `checks.fiveSources`。另有独立 `waterOutlook`（模型、版本、区间与企业依据）、`dispatchModel`。周预测 `forecast` 保留原字段，增加 parameters、backtest.rolling 和点位级 rangeT、inventory、levelTrend，吨数缺测用 null。

### 4. 办理、回传与复核

申报 save → approve → book → adoptPlan → handover → receive → dispose，保持同一批次 ID。申报可带 manifest，后续也可通过 link 关联并登记 manifestStatus 和 manifestWeight。联单更新后需重新三方确认。原始凭证经 upload 上传，传 name、note、dataURL。仅接受 1 MiB 以内的演示 PNG、JPEG 或 PDF。附件下载经 GET /file/{id} 校验 SHA-256。签收更正 correct 使旧回执失效，需重登记处置并重新确认。

工单通过 `key=alerts` 办理。核查员用 `inspect` 提交 owner、note。复核员以 `return`、`close` 或 `refer` 分别退回、办结或登记模拟移送，必须分开提交 basis、conclusion。服务端从会话取复核人，写入时间、快照版本和当时证据。交接签收偏差办结仍需有效处置回执。自有企业用 `explain` 补充说明，以 `appeal` 对已办结或已登记移送的结论申诉，两者均填 note。申诉重新进入核查，同一结论不得重复申诉。

仅账实工单的服务端证据包 `referralEligible=true` 时允许模拟移送，另须 assessment 为“无合理解释”及 explanationReview 记录核实情况。登记后保持待补证。核查员补交反馈后，复核员写明 explanationReview 才能办结。审计、回执与业务状态独立保留。

### 规则与模型版本

沿用 `POST /api/v1/action`。所有操作传最新工作区 version。参数放在 fields，服务端拒绝直接保存和删除。候选变更不影响原值，拒绝时不增加工作区版本。

| 集合 | 动作与岗位 | 关键字段 |
| --- | --- | --- |
| rules | 运维员 propose 或 rollback | name、type、status、scope、inputs、logic、basis、version、validFrom、validUntil、report、note。回滚指定 rollbackFrom，复用历史参数并申请新版本 |
| rules | 审批员 approve 或 reject，运维员 pilot，复核员 evaluate，运维员 publish | 逐步填写 note。试算提供 sample，评估提交 verdict（通过或不通过）。未完成申请可由运维员 withdraw。灰度仅为隔离样例试算 |
| models | 运维员 registerModel | name、type、version、purpose、input、output、trainingData、validationData、performance、boundary、prohibited、monitoring、exitCriteria |
| models | 复核员 reviewModel、运维员 retireModel | 另一账号填写 reviewBasis 和 conclusion（通过或退回）。已复核版本可凭 note 退役。注册表不改变运行算法 |

产废强度系数附 industry、process、reagent、unit（kg/kg）、lower、upper、sampleSource、confidence、conditions。动态偏离阈值附 warnPct、reviewPct、coverageFactor、riskFactor 和 trendFactor。内置规则保留原单位。办理样例与回滚校验见 [verify-rule-governance.mjs](../../scripts/verify-rule-governance.mjs)。

五源采集按同设备同类用途的最新采集记录判断，更新的无效记录不能沿用这台设备的旧有效值。GPS 可附 uncertaintyM（米），时长可附 uncertaintyMinutes（分钟），库存可附 ledgerUncertaintyT（账实差额合成标准不确定度，吨），均与 uncertaintyBasis 配对。核对详情见 `observations[].check`、`checks.intensity`、`checks.fiveSources` 和授权范围内的 `alerts[].evidencePack`。历史参数与复核结果按批次保留，访问权限与工作区一致。
