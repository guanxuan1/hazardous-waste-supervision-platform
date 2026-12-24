# 实验室危废模型 API v1

本机入口为 `http://127.0.0.1:18793/api/v1`。采用原有 [v1 信封与错误码](api-contracts.md)。只使用虚构数据。外部系统可用下列 JSON 格式联调本机适配器，生产认证、设备协议与地址仍需由接入方提供。

先通过 `POST /api/v1/account/login` 登录，后续同源请求使用 `WASTE_SESSION`。访客查询只使用脱敏的固定样本，不能办理业务。登录后按账号可见范围预测、试算和反查。企业、司机及处置岗位看不到跨企业拼车详情和其他点位的周计划样本。身份取自会话，请求体里的 account、role 只做一致性检查。

## 只读查询

| 方法与相对路径 | 关键返回字段 |
| --- | --- |
| [GET /models/forecast](http://127.0.0.1:18793/api/v1/models/forecast) | version、asOf、model、rows、backtest。每点返回 history、days、week（吨）、peers、basis、support、qty、frequency、urgent、samples、reference 和 recommendation |
| [GET /models/dispatch?ids=PC-2612-073,PC-2612-074,PC-2612-075,PC-2612-076,PC-2612-081,PC-2612-082](http://127.0.0.1:18793/api/v1/models/dispatch?ids=PC-2612-073,PC-2612-074,PC-2612-075,PC-2612-076,PC-2612-081,PC-2612-082) | version、model、candidates、excluded 和 plans。每个方案有 feasible、limited、newVehicles、incrementalCost、km、mins 和 groups |
| [GET /trace?ref=GD-2612-038](http://127.0.0.1:18793/api/v1/trace?ref=GD-2612-038) | 批次、任务、联单、回执或工单号精确查询。返回 batch、task、weeklyPlan、stages、checks、observations、issues、closed。失效回执标出 invalidReference |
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
| reagent | 企业经办人 | reagentId、usageKg。分摊同企业、点位和业务日的试剂消耗，冻结产废系数，累计不能超量 |
| monitor | 运维员、企业经办人 | levelPct 或 waterM3，保留批次点位快照 |
| scale | 驾驶员、运维员 | task、value、unit 为 kg 或 t，输入已扣皮净重 |
| level、flow | 驾驶员、运维员 | task、value、unit 为 m3，densityKgM3 和 basis。上游提供经标定的体积变化或累计流量差 |
| gps | 驾驶员、运维员 | task、lat、lon、drift，限交接至签收之间，只有定位无漂移时才作运输佐证 |
| duration | 驾驶员、运维员 | task、minutes、pumpInterrupted，作业时间只能佐证作业过程 |
| ledger | 企业经办人 | day、openingT、generatedT、treatedT、closingT，按同一批次业务日填入，转出取已登记的交接量 |
| confirm | 企业经办人、驾驶员、处置员 | party 为本方岗位，manifest、receipt 必须与当前版本相符，三方分别确认 |

演示管理员可模拟各岗位。多源计量保留原值，排除离线、过期和交接前后 30 分钟以外的数据。称重、液位差、流量分别要求稳定窗口 stable=true。液位还需 postureOk=true。液位、流量、作业时长均需 pumpInterrupted=false。GPS、时长均需设备在线和有效校准。每个设备只取最新有效记录，每类重量用一个独立来源，不足两类不计算极差。称重按吨折算，体积按 m³ × kg/m³ ÷ 1000 换算。试剂理论量为 Σ(usageKg × factor) ÷ 1000。账实差额为期初加产生量，减交接量、处理量和期末量。三类重量具备正数 uncertaintyT 与 uncertaintyBasis 后，按独立标准不确定度合成，演示覆盖因子为 2。逐对超限或三者均明显偏离交接登记量时触发冲突。未标定仅按演示差额规则 GZ-2612-002 试算，不能判闭环。GPS 和时长不参加重量计算。

`/state` 在授权投影后返回每个批次的 `evidence`，与 `/trace` 同口径，含 closed、complete、missing、openCases、validSources、conflict、calibrated 和 model。详细来源与比较见 `checks.fiveSources`。另有独立 `waterOutlook`（模型、版本、区间与企业依据）、`dispatchModel`。周预测 `forecast` 保留原字段，增加 parameters、backtest.rolling 和点位级 rangeT、inventory、levelTrend，吨数缺测用 null。

### 4. 办理、回传与复核

申报 save → approve → book → adoptPlan → handover → receive → dispose，保持同一批次 ID。申报可带 manifest，后续也可通过 link 关联并登记 manifestStatus 和 manifestWeight。联单更新后需重新三方确认。原始凭证经 upload 上传，传 name、note、dataURL。仅接受 1 MiB 以内的演示 PNG、JPEG 或 PDF。附件下载经 GET /file/{id} 校验 SHA-256。签收更正 correct 使旧回执失效，需重登记处置并重新确认。

工单通过 `key=alerts` 的 inspect、return、close 办理。核查员提交，复核员归档或退回。处置完成、附件回传、全部节点齐备和工单办结分别记录。证据不足时不会用 GPS 或历史均值填补缺测净重。可在 [verify-lab.mjs](../../scripts/verify-lab.mjs) 查看整套可执行请求及负例。
