# 系统架构与迁移说明

工程根同时承担仓库根的职责。公众门户、监管工作台各有自己的依赖锁、路由、构建入口。Java 模块化单体统一处理监管业务。工作台沿用参考项目的 `ims` 目录名，目录内只包含危废监管功能。

### 校验决策与审计

环境分局使用 `#supervision` 的 `BranchDesk`。授权工作区提供业务单据与本辖区新企业入驻回执摘要，待核验申请由 `useRegistrationQueue` 提供。`branch/chain.ts` 根据企业、辖区、关联单号和实际证据推导 16 个环节。审批通过既有 `WaterHub` 和版本化命令办理。其他端进入原监管总览。

仅在新建本机东莞四端演示库时，以种子中的 `YW-2612-007` 决定企业与处置中心账号归属，`demo_fixture` 记录初始样本版本。旧库维持原账号所在单位，启动时按各自样本校验固定登录。新派车记录使用 `pickupFlowVersion=2`，由服务端按接单、到场、核验、影像、收水次序校验。详见[废水接口](backend/api-contracts.md#零散工业废水)。

工作台的规则库、模型注册表、批次追溯和预警工单复用同一份授权快照。`Change` 将规则与模型写入分别交给 `RuleGovernance`、`ModelRegistry`，普通档案保存入口不再允许直接编辑规则和模型。候选版本与生效参数分开存储。发布归档和相关液位复查在同一事务中完成。

`TraceInput` 接受分摊、设备及库存记录。`IntensityCheck` 校验参数适用性，`FiveSources` 筛选可信读数，`ReviewThreshold` 留存风险、历史趋势和分级参数。`TraceChecks` 将当次结果写入批次并联动异常工单。工单复核、企业说明及申诉由 `AlertWorkflow` 办理，复核人、时间、依据与结论随操作持久化。业务查询要求已认证会话，匿名访问返回 401。受限岗位经 `AccessPolicy` 过滤跨企业样本、内部版本和复核材料后再计算可见结果。

`StateResponse` 为运营分析单独生成 `waterGeneration`。产业中心运维员可按可见企业获取已登记月报的企业名、辖区、月份和废水产生吨数，其他岗位按已授权月报生成汇总。原始月报仍由 `AccessPolicy` 过滤。

```mermaid
flowchart TD
  U[同源浏览器] --> P["/ 互动门户"]
  P --> I["/ims/#registry 档案画廊"]
  I --> Z[Zustand 工作区]
  Z --> A[功能 API 与 Axios]
  A -->|/api/v1| S[Spring Security 和 MVC]
  S --> C[操作命令与查询]
  C --> R[监管业务域]
  R --> D[仓储端口]
  D --> J[SQLite JDBC]
  J --> L[(本地数据库)]
```

## 三种运行方式

| 场景 | 浏览器入口 | 资源和 API |
| --- | --- | --- |
| 日常开发 | `127.0.0.1:5175` | 门户 Vite 将 `/ims` 代理至 5176，将 `/api` 代理至 18091。工作台复用根路径下的 `/assets/` |
| 本机预览 | `127.0.0.1:8791` | Spring 只挂载两个构建目录。门户静态入口、工作台、API 同源 |
| 本机容器 | `127.0.0.1:8791` 或指定的宿主端口 | 多阶段构建，同一 Java 进程，单独的数据卷。详见[部署](workflow/deployment.md) |

## 迁移范围

| 初版职责 | 现在的维护位置 |
| --- | --- |
| 门户页面、动画和主导航 | `frontend/src/views/home`、`features/portal`、`components/layout`。Three.js 画廊与工作区共用配色和字体。模型在门户内使用，业务记录由工作区按账号加载 |
| `app.js` 导航、岗位、全局检索 | `ims/src/App.tsx`、`router/navigation.ts`、`layouts`、`features/supervision/stores` |
| 系统公告与报表 | `ims/src/features/workspace` 与 `ims/src/features/analysis`。统计指标、范围计算和 Recharts 可交互趋势图独立维护 |
| 既有表单、地图、业务表格 | `ims/src/components/operations` 和 `features` 下的 JavaScript 业务模块。由 React 容器管理挂载、刷新和清理 |
| Python HTTP、业务事务、样本 | `backend/waste-bootstrap`、`waste-regulation`、`waste-contracts`。新服务无需启动 Python |
| 原 `/app.html#trace/编号` | `frontend/public/app.html` 保留查询串和散列，工作台把旧链接和已打印的二维码统一定位到 `/ims/#traceability/编号`。原未版本化 API 客户端需切换到 v1 |

## 模块画廊与构建资源

门户和工作台共用 `frontend/public/assets/logo.svg`，开场立体标志按同一 SVG 的两条路径建模。`/` 从平台标志开场，`/#about` 介绍从产废申报到处置回执的业务流程。两段均可直接进入画廊，`/#modules/dispatch` 和旧地址 `/#modules/booking` 都能定位收运卡片，登录且有权限时点击进入 `/ims/#cockpit/screen`。画廊使用用户提供的 Active-Theory 源码改编，保留材质、粒子、相机与指针效果。模型、纹理和字体位于 `frontend/public/assets/active`。本地预览在门户目录仅允许读取 `spine.raw`、`chainlink.raw`、`flower.raw` 三个几何资源。`scripts/smoke.mjs` 会检查模型数据长度和字体可用性。工作区无需加载 WebGL 场景。

门户开场与画廊共用一个 WebGL 上下文和动画循环。切换时才合成两个场景。对话框打开时降低背景帧率，循环按当前打开状态恢复，避免组件卸载后丢失关闭通知。

## 页面和业务边界

[工作台页面索引](../CONTRIBUTING.md)按源码模块登记路由。各模块 `menu.json` 提供页面信息，`FeaturePage.tsx` 负责注册。门户与工作区共用 `frontend/src/components/account/audience.ts`，依据登录会话中的岗位与机构确定业务端和首页。工作台通过 `ims/src/router/audience.ts` 过滤一级模块、当前模块页签与直达链接。顶栏只展示岗位模块与常用工具。全局搜索收到有效关键词后才查询授权范围内的匹配项。空地址、未知地址、旧 `#home` 及未授权地址进入当前身份首页。切换账号时重建工作区，防止沿用原有缓存。数据和办理授权仍由服务端执行，见[四端岗位与数据范围](backend/api-contracts.md#四端岗位与数据范围)。

`#workbench` 显示当前岗位的待办、业务快捷入口与批次核对。常规页面通过 `SectionBar` 提供横向导航，废水办理沿用页面内的业务页签。`WorkspaceFlow` 仅显示当前页。收运调度在同一布局内挂载 `DispatchPage`，按岗位显示可用的地图工具。返回门户时沿用模块画廊地址。

`features/shared/water/WaterHubHost.tsx` 挂在工作区布局中。业务页通过 `openWaterHub(kind, id)` 传递事项及可选编号。面板在当前授权快照中查找记录，复用单据表格、入驻审核、证据和收件箱。联单视图沿用拉水申请编号。切换主要页面或账号时卸载面板，业务写入仍携带原版本并经服务端鉴权。

基础档案和源头溯源分别使用全宽环形画廊和交互图谱，进入后只显示目标页。源头溯源各页通过 `TraceToolbar` 的标题下拉切换业务。产废批次由 `useTraceSteps` 按选中批次读取校验环节。切换批次时取消旧请求，校验结果须与工作区版本一致。图谱节点、处理流程时间轴与全过程校验网格共用 `trace-stages.ts` 生成的有序环节与显示内容。收水联单仍按自身业务记录展示十个环节。`trace-layout.ts` 按废物类别布局全部筛选结果并选取同企业或同接收单位的邻近连线。`useTraceCamera` 管理指针锚定缩放、双指手势、平移和复位。`TraceGraph` 以按钮呈现订单、类别和环节，`TraceField` 在 Canvas 中对同一批粒子执行球面投影和平面插值，并同步移动订单按钮。视角静止时复用粒子和连线底图，悬停高亮及流动光点在独立图层更新，切换悬停对象不重启动画。`TraceRecord` 提供流程记录弹窗，`declaration.ts` 的表格数据用于预览和按需加载的 Word 导出。动效可暂停，并遵循系统的减弱动态效果偏好。原批次列表保留在总览内。`usePageFlow` 缓存同一账号和岗位已访问的常规页面，按地址记住滚动位置。导航选中项、标题和可见内容由当前路由决定。滚动不会改写地址，切换页面时隐藏已访问的其他页面，保留表单事件和表格状态。统计图在接近视口时绘制。业务页可在哈希路径后用 `metric` 和 `group` 指定已登记的指标和分组。页面从当前数据快照计算明细，表格和图形视图共享该结果。切换指标时清空旧的表格筛选，刷新链接后可重新定位。表单从当前账号读取办理人姓名，办理命令由服务端核对会话、角色、所属企业及记录版本。

收运入口 `DispatchPage.tsx` 复用 `features/analysis/screen/DispatchScreen.jsx`。`dispatchTarget` 将旧路径转成 `view`、`id` 和筛选参数，`screenEntry` 在当前会话可见的快照中定位。身份变化时重新挂载，清空勾选、表单和回放。`ScreenOperations` 在右栏挂载原有办理表单，保留版本检查和服务端授权。其余操作页继续通过 `OperationPage.tsx` 挂载。

门户和工作区共用个人中心。会话 Cookie 只携带随机令牌，服务端根据账号编号和凭据版本解析当前身份。企业凭据绑定企业编号，员工继承企业，平台岗位关联原有用户档案。`SqliteAccounts` 在启动时增量创建凭据和审计表。`AccountService` 校验密码并约束可分配岗位，`AccessPolicy` 限制工作快照、附件和写操作。门户公开介绍和登录注册。预览服务验证工作台 HTML 及旧入口的会话，失效时重定向到 `/#login`。数据接口单独验证会话，禁止缓存匿名拒绝响应。工作台仅接受带有效账号的快照，收到 401 返回门户。离开页面时隐藏工作区，从浏览器历史缓存恢复时重新加载，跨标签身份变更后重新验证。外部统一身份和运营商号码核验尚未接入。

本机多端协作由 `/#collaboration` 进入。`desk1.localhost` 至 `desk4.localhost` 和原入口共用同一端口、服务与业务库。`loginWindows.ts` 为登录与协作共用的四端入口表，窗口编号用于区分主机和存储、预选演示账号。会话 Cookie 不指定 Domain，各窗口的登录、退出和同源存储事件相互隔离。所有请求仍按实际 Host 校验 Origin，仍由服务端从会话读取身份并核对单位、辖区、任务与版本。

工作台获得焦点、重新可见或可见满 10 秒时查询最新授权快照。相同版本沿用原对象，手动刷新与写入优先。入驻申请使用独立修订号，工作台和入驻核验面板共享队列，业务版本未变时也检查新申请。过期的表单保留输入并阻止重复提交。

默认本机预览和开发启动脚本在未指定业务库时为东莞演示启用 `waste.demo-logins`。服务端限定东莞场景、回环监听与非容器模式。`LocalInitialPasswords` 比对完整样本，仅对四个已启用的原始岗位提供固定的公开示例密码。`AccountService.demoPin` 将端名解析为原编号，复用登录校验确认示例密码仍有效。已有库中同值密码可继续预填，其他个人密码不会返回或被覆盖。正式登录沿用原有会话、限流、岗位授权和审计。其余岗位的初始口令通过本机管理员文件分发。

监管总览由 `verification-model.js` 汇总五类规则并按选中批次计算节点状态，`batch-picker.js` 在弹窗内筛选当前用户的可见批次，仅在确认选中时把批次编号交给 `verification-flow.js`。当前批次、环节选择和最近查看记录仅在已挂载的流程组件内维护。点位数据使用 `siteRows`，近邻结果使用 `anomalyRows`，风险线索复用 `risk-signals.js`。批次筛选不改变全量统计或工单过滤条件。规则明细沿用工作台弹窗、操作表格和导出。

智能校验与监管的 `risk-overview.js` 基于当前角色可见快照统计办理状态及辖区风险。操作表格 `table.js` 的可选 `bindFilters` 将图表的选择写入同一张表的筛选状态，表格重绘时同步选中项。`measurement-table.js` 计算各校验结果占比时，使用 `filtered('flag')` 保留指标、辖区和搜索条件。点击结果后，卡片、表格和 CSV 按完整条件读取数据。详见[智能校验与监管设计参考](frontend/智能校验与监管设计参考.md)。

顶部的收运调度直达 `#cockpit/screen`，其余五个可见模块直接展示各自总览。处置监管在顶栏隐藏，处置总览仍使用 `#disposalOverview`，处置记录使用 `#disposal`。

运营分析各页面独立展示，`AnalysisHeader` 从模块菜单生成专题入口。运营总览和报表共用 `useReport`、`ScopeControls` 和企业明细组件。`metrics.ts` 在当前用户可见的快照内分别计算本期与前一等长周期。`#analysis` 的 `Panorama` 使用当前环节已登记重量的批次绘制放射图、构成和流向，`panorama.ts` 统一分组及流带宽度计算。数据明细复用 `ReportCharts` 的逐日对比、构成和导出，`CompanyTable` 的搜索仅影响企业列表和对应导出。

## 设计边界

- 同一个批次的签收、偏差预警、处置、更正及归档会共同改变记录。它们在同一业务域、同一次提交中执行。功能菜单和后端事务边界各自划分。
- 本地演示沿用 SQLite 以直接读取现有记录、版本、附件和审计链。参考项目中的 MySQL、Redis、统一身份、模型推理与监控平台未启用。切换生产库前需定义机构归属、并发模型、迁移校验及回退方案。
- 现有快照 API 适合小规模虚构数据，工作台在本地筛选、分页和导出。服务端按账号过滤后返回快照，生产大数据量场景仍需按范围查询和分页。
- 初版保留在本机 `legacy/python-preview/`，与 Git、Docker 上下文及发布包隔离。当前运行库在 `data/`，静态站点无权直接读取该目录。

## 独立业务单据与旧库兼容

`BatchIndex` 在新申报或收水联单的写事务中发号。SQLite 启动事务补齐缺号记录及可确定的临时段，对 `records.body` 中的 `batchNo` 建唯一索引，保留原 id、版本、外键和附件。东莞预置企业按场景标识补市级区域码。档案补录通过 `Change` 同步批次及审计，已有确定段保持不变。二维码和摘要按当前号生成，曾用号仍能定位本批。

`BatchLinks` 从权限过滤后的快照构造关联，不持久化跨表副本。预约、派车、交接和签收等内嵌步骤沿用原记录，内部定位号不代表已接入外部系统。`BatchTrace` 在工作台快照和单批反查时调用 `BatchTrust`，只读取授权投影。源头质量关注最新采集状态，五源比对复用 `FiveSources` 选取的有效读数与 `TraceChecks` 的计算结果。三层指标不写回数据库，不触发流程或新工单。

`dossiers` 复用 records、sequence、revisions、attachments 和现有事务。读取旧库时缺失集合返回空数组，首次新增时按集合写入或更新编号计数，无需建表或重新导入样本。回退前在服务停止时备份完整数据目录，旧版本会忽略新增集合，保留数据库以便重新部署新版，不能用空库覆盖。前端及服务端需配套升级。

`Dossiers` 分发单据操作，`WaterRecords` 管理报备、合同、年度计划、收水联单、月报与检测，`FieldWork` 负责改造版本、周计划与司机反馈。危废仍走 `BatchWorkflow`，废水通过独立编号、上游编号和企业名称关联。运营统计按数据源分别核算。共用工单和日志保留来源编号。

### 实验室危废预测与配载

`LabForecast` 在按当前会话过滤后的数据上生成预测，工作区与查询接口共用一套计算。周计划由 `FieldWork` 在写事务内重算并保存。批量配载和园区沙盘都调用 `LoadOptimizer`。调度员确认后 `DispatchPlan` 校验版本并重算，复用原派车约束。`BatchTrace` 对授权批次整理 15 个证据节点，`TraceChecks` 核对多源计量和账实偏差。详见[算法、限制与验证](lab-models.md)。

`DispatchTrip` 按一车一趟未完成任务组织执行。新派车批次共享 `tripId` 和版本一致的 `plannedRoute`。调度决定保留原始快照，改派时在同一事务中更新新车、原车剩余成员及关联事件。司机按站序执行，签收检查整车取运进度。服务端从同一快照派生等待原因、站号和车次锁定标志，受限角色无需读取完整配载快照。

新增字段沿用现有 JSON 记录，无需建表或回填。旧车次按未完成的车牌关联，已完成工时保留原估算方式。回退代码前应暂停调度写入并保留数据库备份，旧版不执行车次顺序与整车签收检查。

## 东莞离线场景

`SqliteRegistry` 默认从 `demo/dongguan.json` 初始化空库，直接启动 JAR 无需设置环境变量。工作台各模块共用同一份授权快照。默认预览与开发脚本使用 `data/preview-dongguan.sqlite3`，东莞专项启动脚本使用 `data/dongguan.sqlite3`。登录后按岗位读取指定数据库，已有库不重新灌入样本。兼容测试显式指定 `WASTE_SCENARIO=park` 和独立临时库以加载 `demo/state.json`。企业、产废点通过可选字段 `scenario`、`town`、`longitude` 和 `latitude` 提供 WGS84 模拟位置。

`demo/dongguan-routes.json` 由服务端 DongguanRoads 与工作台 roadNetwork 共同读取。0 至 22 号节点留给原版园区。东莞企业节点从 23 起，路径几何按同一编号查找。离线图的简化和速度假设见[测试指南](东莞场景测试指南.md)。

## 东莞调度大屏

顶栏只保留“收运调度”入口，指向 `#cockpit/screen`，综合驾驶舱的地图也可直达。工作台复用会话与快照，在导航下方的内容区嵌入大屏。`dispatchViews` 提供八项业务切换和搜索入口。桌面和手机复用 `useWorkspacePanel` 的开关与焦点管理。标题菜单或再次点击顶部“收运调度”可打开临时菜单，选择后关闭。切换业务通过现场栈保留地图视野与园区筛选，菜单不占大屏布局宽度。代码位于 `ims/src/features/analysis/screen/`。screenData 从当前账号的可见数据归集任务、企业、设备、预警及废水单据，收运路线复用 routePlan 和服务端方案预演。地图浏览、悬停、回放和方案预演只读。显示位置为模拟，载荷和状态取业务记录，不为无任务车辆虚构坐标。

`dispatchGroups` 复用 `dispatchViews` 的标识，将八项业务分为四组。Navigation 与 ScenePicker 共享入口和选中状态。useDispatchScene 分开维护业务视图和地图专题。进入办理时在内存保存总览，嵌套预演和任务详情保留上一级。CityMap 记录相对底图的平移和缩放。恢复时只还原显示条件和记录标识，重新从当前快照取数。临时面板不改写账号布局偏好。

大屏与工作台共用 Accounts、useWorkspace 和 operations。DispatchHeader 切换工作区。CockpitPanels 展示待办、运力、预警和区域，TaskCenter 负责收运任务表格与办理详情，PlanningCenter 负责三方案对比，PlanningMap 复用 CityMap。原看板、单批路线、预测和周计划分别由 TaskStrip、LogisticsPanel 和 ForecastWork 承载。ScreenOperations 把原表单和记录详情挂入右栏，复用原有校验、回调和命令。表单保留打开时的版本，后台同步不重新构造控件。提交仍经工作台的版本检查和原服务端授权、流转与审计流程。账号或角色变化会重建大屏。

预演按当前园区内勾选的批次编号和快照版本请求。选择变化时取消旧请求，过期结果不参与展示和确认。批量确认提交勾选编号与策略，由服务端复核。单批路线选择、确认派车与批量确认是独立操作。

暗色底图通过 `python scripts/dongguan-screen-map.py` 由同一份东莞矢量数据生成，坐标和原地图一致。浏览器检查用 `node scripts/verify-dispatch-screen.cjs`，需要本机初始东莞实例、Chrome 和 Playwright。

### 东莞分级地图与车辆信息

全市总览沿用 SVG。放大后由 `analysis/components/DetailMap.jsx` 和 `dongguanTiles.js` 按视窗绘制 Canvas，点位及轨迹继续使用同一坐标。街区数据按 8 × 6 的网格拆分，本地加载相交分块并按要素编号去重。显示层通过 `dongguan-lines.js` 还原路段中间折点，派车矩阵、计费依据和历史路线编号保持原值。素材均位于 `frontend/public/assets/`，由本地服务提供。

`VehiclePreview.jsx` 对照当前可见任务与车辆资料绘制浮卡，挂载到全屏元素或文档根层。大屏、预演和回放共用 `CityMap` 绑定车辆，驾驶舱使用相同的浮卡。悬停不提交业务命令。

### 大屏侧栏布局

`DispatchCharts.jsx` 复用 `taskRows`，排除已批准待预约的批次，按申报日统计近 7 或 14 日的计划申报量、实际交接量、签收率与完成率。环比使用前一等长期间。四个地图抽屉互斥，独立于趋势和区域分布。地图总览的弧线按起终点去重，仅表达当日任务流向。道路定位、轨迹回放与预演仍使用原路径。

`analysis/screen/ModuleMenu.jsx` 管理四个模块开关，按当前账号和角色将布尔值写入浏览器 localStorage。存储不可用时仍能在当前页面操作。纯图与业务详情是临时视图，不写入偏好。布局切换保留同一个地图实例，按画布比例缩放平移偏移量。地图下方五阶段条独立于侧栏开关。开关不改变图层、专题筛选、权限或业务状态。

## 模型快照

服务端先执行 AccessPolicy 授权投影，再由 StateResponse 汇总批次证据、独立废水测算和预测参数。BatchTrace 与详情共用闭环判定。现场作业估算参与路线搜索及写事务内重算。所有预测、监控和预演均为只读，人工确认仍需业务命令。详见[实施验收](design/模型改进与预测算法-实施验收.md)。
