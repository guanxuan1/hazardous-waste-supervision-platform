# 门户与工作台开发

两个工程使用 React 19、TypeScript 严格模式、React Router 7、Vite 6 和 Tailwind CSS 4。版本由各自的 `package.json` 与 `package-lock.json` 固定。使用 Node.js 22.12 或更高版本，在对应目录执行 `npm ci`、`npm run typecheck`、`npm run build`。已有本地用例时运行 `npm test`。

## 目录和组件

| 任务 | 入口 | 验收关注点 |
| --- | --- | --- |
| 门户 | `frontend/src/features/portal/` | 三维模块卡片、登录和个人中心、业务流程、直接访问、键盘焦点与静态回退 |
| 工作台导航 | `ims/src/features/*/menu.json`、`router/`、`layouts/` | 一级菜单与二级路径唯一，刷新和深链定位一致，路径参数使用稳定编号 |
| 查询与写入 | `ims/src/features/supervision/api`、`stores` | [请求契约、取消和错误处理](http-client.md) |
| 图表与报表 | `ims/src/features/analysis/` | 指标、日期、维度、单位和导出范围一致，图表提供可键盘进入的逐日明细 |
| 档案与办理 | [各业务模块](../../CONTRIBUTING.md) | 记录选中、审批前置状态、岗位限制、重复提交和失败后的输入保留 |

新组件使用 PascalCase，页面名以 Page 结尾，Hook 以 use 开头，样式文件用小写连字符。按功能收纳 API、组件、状态和计算。跨页面数据放入 Zustand，临时筛选和开合状态尽量限定在相关组件内。优先使用语义化 HTML；复合控件采用 Radix，分析图按需加载 Recharts。未接入外部错误上报。

原有档案、调度、工单等业务模块保留为 ES 模块，`OperationPage.tsx` 仅交出页面内容区。React 页面和适配模块不能同时写入同一节点。新增界面优先写 TSX。保留的表单与数据表统一通过 `components/operations/ui.js` 生成，业务文本先转义，命令统一经 `operations.ts` 调用。每个入口可以独立迁移为 TSX。迁移时保持同名且只保留一个默认导出文件。

## 页面开发

各业务模块在 `features/<模块>/pages` 单独维护页面。使用[页面索引](../../CONTRIBUTING.md)定位入口。菜单标题、图标、头图、顺序和页面标识由模块内的 `menu.json` 声明。新增或改名后执行 `node scripts/check-pages.mjs --write`。页面共用的组件和计算放在所属业务目录，跨页操作使用稳定编号和业务上下文。

导航、顶栏、标题栏和筛选位于 `layouts`，全局搜索、帮助和个人中心入口分别位于 `layouts/dialogs`。存量全局样式由 `styles/index.css` 依次引入，保留原有层叠次序。新增页面的局部样式可从本页导入，并用独立选择器或 CSS Modules 限定作用域。

## 连续浏览、指标与表单

- `layouts/hooks/usePageFlow.ts` 按菜单顺序观察分区位置，滚动只替换当前网址。区块使用稳定的 `data-page` 和独立的 `OperationPage` 表格缓存。动态插入按钮后同步调用 `clean(root)` 绑定局部事件，避免跨区选择同名节点。验证同屏衔接、返回时保留筛选、折叠和窗口缩放、任务看板内部滚动。
- 存量业务页在生成目标 `table()` 前调用 `kpis(items, targets)`，按顺序为每项配置业务路径、操作或明细条件。`components/operations/metrics.js` 只在当前页同步渲染期间记录选择，明细可按 `filter`、`match` 或 `group` 限定。跨页使用 `metricURL` 生成带指标和分组的地址，不在链接中保存整条记录。
- 通用表单固定选项使用 `select`。允许新值的建议项设置 `allowOther`，联动选项通过 `setChoices` 更新。仅展示的审核身份设置 `displayOnly`，禁止以该字段覆盖服务端审计身份。

## 视觉与验收

门户和工作区共用 `frontend/src/components/active-theme.css` 的深色背景、青绿色操作色、紫色和雾蓝色光效及 NB 数字字体。账号组件位于 `frontend/src/components/account/`。`inertiaScroll.ts` 在门户和工作台入口把离散滚轮步进转成短暂减速滑行；偏好减弱动效、弹窗、侧栏与表格等内部滚动及三维画廊保留原生行为。服务端 Cookie 表示登录会话，`localStorage` 只发送跨标签页刷新时间。七模块在 `layouts/Workspace.tsx` 中切换内容，`WorkspaceHeader.tsx` 展示一级入口。基础档案由环形画廊提供二级入口。`useArchiveMotion.ts` 管理轮播、指针跟随、拖动和悬停，画廊不可见时停止逐帧更新。`archive-flight.ts` 在路由切换时保留封面，减弱动态效果时使用普通链接。其余模块通过 `Navigation.tsx` 展示二级菜单。工作区的玻璃高光由 `useGlass` 复用单一浮层。卡片、任务看板和工具栏通过 `desk` 容器宽度适配侧栏开合。注意验证与处置监管共用的批次操作、表单及弹窗。状态同时显示文字。门户动效关闭后仍能完整阅读；工作台确认弹窗需说明办理对象与结果。验证桌面 1440 像素和手机 390 像素下的键盘导航、空态、报错、分页、下钻与返回。共享照片、地图和品牌图形放在 `frontend/public/assets`，工作台的打包文件使用 `/ims/assets/` 前缀。

### 门户开场与模块画廊

`content/catalog.ts` 的七个 `route` 按 `menu.json` 的 `order` 与 `landing` 配对。`FacilityScene.tsx` 统一管理开场、介绍和画廊的滚轮、指针、键盘和地址定位。`Opening.tsx` 提供可跳过的光环和平台文案，`scene/opening.js` 绘制立体标志与光轨。对话框打开时滚轮和键盘交给对话框，主循环降低帧率。`Workflow.tsx` 保留四个办理阶段与两个查询入口。三维场景在 `features/portal/scene` 按需加载，使用提供的 Active-Theory 画廊源码、模型与纹理。卡面内容使用平台自己的图片和业务说明。关闭 WebGL、场景不可用或要求减弱动效时，卡片及直达链接仍可导航。

### 处置、监管、分析和平台数据视图

四个总览在各自的菜单中用 `landing` 声明，样式在 `shared/module-views.css`。保持原有业务页链接与岗位权限。处置和计量视图用 `shared/weights.js` 按全部筛选结果设定条形刻度。运营分析的趋势、排行和企业对比卡使用同一统计周期与辖区。验证总览指标跳转后筛选条件可重置，图形与表格导出内容一致。

### 档案与溯源数据视图

基础档案总览由 `ArchiveGallery.tsx` 使用 CSS 透视变换展示九类档案和「一企一档」。`archives.ts` 将封面和分类绑定到菜单 ID。「一企一档」使用 `#registry?view=records`，各页通过「返回档案」回到画廊。带记录编号或指标的链接直接显示对应列表。`archive-deck.js` 为本模块的记录提供环览模式，复用档案卡的渲染及操作权限。环览每页最多 36 条，筛选后重新编号。`record-visuals.js` 将档案数据映射到卡片，`archive-art.js` 提供配图。产废点与暂存设施使用 `level-metrics.js` 生成统计项，液位柱与当页记录顺序一致，储罐、余量刻度、液位柱和统计筛选共用 `liquidLevelRule` 的阈值。减弱动态效果时关闭过渡，未选择过视图的记录列表默认使用网格。

档案与溯源在统一工作区加载，两组导航分别读取对应菜单。图形视图共用 `shared/record-cards.js`，业务卡片在各自模块下。表格的展示偏好以 `record-view:<页面ID>` 分开存储。企业、点位和批次链接使用现有编号，关联范围、状态与计量按[业务验收](../../prd/监管业务.md#档案和批次追踪)核对。

### 收运数据视图

收运各页通过 `features/logistics/components/BatchTable.js` 向共用表格传入可选的 `visual` 配置。`components/operations/table.js` 负责搜索、筛选、视图选择、分页及 CSV 导出。`render(part, filtered)` 的第一个参数是当前页，第二个参数是所有命中记录，用于统一图表刻度。展示偏好按 `lg-view:<页面ID>` 保存在本标签页，浏览器禁用会话存储时当前页面仍可切换。

任务看板、路线图册、需求对比图、预约卡和计量卡由对应页面独立接入。批次操作复用 `actionFor`，地图和卡片共用 `previewTrip`，车辆图复用配载方案的在执行批次。预约与交接预览只更新界面，提交仍由原有表单和业务命令完成。处置监管等未传 `visual` 的页面保留原表格。


### 收运任务工作台

`#dispatch` 可带批次编号，`#dispatch/in-transit` 默认选中在途。旧 `#routes` 与 `#tracking` 只作兼容跳转，菜单只登记 `DispatchPage.tsx`。工作台由 `DispatchSession` 管理三个视图和勾选集合，角色切换后清除勾选。`domain/tripState.js` 负责展示状态、告警归类和路线所需的配载信息。状态筛选器支持一条记录同时属于运输阶段和异常集合。表格与卡片共用勾选状态，导出跳过选择框。

`RouteBoard` 按当前阶段组织数据和操作，`RouteMap` 负责方案比较和轨迹。`#dispatch/optimize` 预选待派车任务。`requestPlan` 读取模型方案，`batchPlan` 按编号关联当前版本的车辆和批次。`BatchPlanner` 与园区沙盘只在确认后提交 `adoptPlan`。`VehicleView` 按车辆展示在执行批次和历史记录，点击批次回到详情。

### 实验室与废水业务

`registry/pages/LabsPage.js` 与收运周计划共用 `logistics/domain/forecast.js` 关联的服务端 forecast 结果，运营报表读取同一版本。全过程追溯通过 `trace-model.js` 打开按编号反查或批次校验。园区沙盘使用已有路网与 `batchPlan`，不复制派车校验。司机节点记录在原批次，异常统一在监管工单中处理。`shared/water/` 提供企业及中心共用的单据表单与操作。水量核对区分单月库存、处理去向和单笔联单量差。跨月收运与接收分别入账，不以月总量之差判定单笔异常。
