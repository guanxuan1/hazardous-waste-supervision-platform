# 门户与工作台开发

两个工程使用 React 19、TypeScript 严格模式、React Router 7、Vite 6 和 Tailwind CSS 4。版本由各自的 `package.json` 与 `package-lock.json` 固定。使用 Node.js 22.12 或更高版本，在对应目录执行 `npm ci`、`npm run typecheck`、`npm run build`。已有本地用例时运行 `npm test`。

## 目录和组件

| 任务 | 入口 | 验收关注点 |
| --- | --- | --- |
| 门户 | `frontend/src/features/portal/` | 首屏照片、图层开关、流程分段、功能目录、键盘焦点、减弱动效 |
| 工作台导航 | `ims/src/features/*/menu.json`、`router/`、`layouts/` | 一级菜单与二级路径唯一，刷新和深链定位一致，路径参数使用稳定编号 |
| 查询与写入 | `ims/src/features/supervision/api`、`stores` | [请求契约、取消和错误处理](http-client.md) |
| 图表与报表 | `ims/src/features/analysis/` | 指标、日期、维度、单位和导出范围一致，图表提供可键盘进入的逐日明细 |
| 档案与办理 | [各业务模块](../../CONTRIBUTING.md) | 记录选中、审批前置状态、岗位限制、重复提交和失败后的输入保留 |

新组件使用 PascalCase，页面名以 Page 结尾，Hook 以 use 开头，样式文件用小写连字符。按功能收纳 API、组件、状态和计算。跨页面数据放入 Zustand，临时筛选和开合状态尽量限定在相关组件内。优先使用语义化 HTML；复合控件采用 Radix，分析图按需加载 Recharts。未接入外部错误上报。

原有档案、调度、工单等业务模块保留为 ES 模块，`OperationPage.tsx` 仅交出页面内容区。React 页面和适配模块不能同时写入同一节点。新增界面优先写 TSX。保留的表单与数据表统一通过 `components/operations/ui.js` 生成，业务文本先转义，命令统一经 `operations.ts` 调用。每个入口可以独立迁移为 TSX。迁移时保持同名且只保留一个默认导出文件。

## 页面开发

各业务模块在 `features/<模块>/pages` 单独维护页面。使用[页面索引](../../CONTRIBUTING.md)定位入口。菜单标题、图标、头图、顺序和页面标识由模块内的 `menu.json` 声明。新增或改名后执行 `node scripts/check-pages.mjs --write`。页面共用的组件和计算放在所属业务目录，跨页操作使用稳定编号和业务上下文。

导航、顶栏、标题栏和筛选位于 `layouts`，全局搜索、帮助和岗位选择分别位于 `layouts/dialogs`。存量全局样式由 `styles/index.css` 依次引入，保留原有层叠次序。新增页面的局部样式可从本页导入，并用独立选择器或 CSS Modules 限定作用域。

## 视觉与验收

门户及通用工作台沿用初版深绿导航、浅色工作区和亮黄绿操作色。收运调度的独立布局由 `features/logistics/FleetWorkspace.tsx` 按需加载。横向导航沿用 `menu.json` 排序，短标题和摘要在 `cover/sections.ts` 定义。`cover` 管理首屏排版和动效，`styles/desk.css` 只作用于收运业务区。注意验证与处置监管共用的批次操作、表单及弹窗。状态同时显示文字。门户动效关闭后仍能完整阅读；工作台确认弹窗需说明办理对象与结果。验证桌面 1440 像素和手机 390 像素下的键盘导航、空态、报错、分页、下钻与返回。共享照片、地图和品牌图形放在 `frontend/public/assets`，工作台的打包文件使用 `/ims/assets/` 前缀。

### 收运数据视图

收运各页通过 `features/logistics/components/BatchTable.js` 向共用表格传入可选的 `visual` 配置。`components/operations/table.js` 负责搜索、筛选、视图选择、分页及 CSV 导出。`render(part, filtered)` 的第一个参数是当前页，第二个参数是所有命中记录，用于统一图表刻度。展示偏好按 `lg-view:<页面ID>` 保存在本标签页，浏览器禁用会话存储时当前页面仍可切换。

任务看板、路线图册、需求对比图、预约卡和计量卡由对应页面独立接入。批次操作复用 `actionFor`，地图和卡片共用 `previewTrip`，车辆图复用配载方案的在执行批次。预约与交接预览只更新界面，提交仍由原有表单和业务命令完成。处置监管等未传 `visual` 的页面保留原表格。


### 收运任务工作台

`#dispatch` 可带批次编号，`#dispatch/in-transit` 默认选中在途。旧 `#routes` 与 `#tracking` 只作兼容跳转，菜单只登记 `DispatchPage.tsx`。工作台由 `DispatchSession` 管理三个视图和勾选集合，角色切换后清除勾选。`domain/tripState.js` 负责展示状态、告警归类和路线所需的配载信息。状态筛选器支持一条记录同时属于运输阶段和异常集合。表格与卡片共用勾选状态，导出跳过选择框。

`RouteBoard` 按当前阶段组织数据和操作，`RouteMap` 负责方案比较和轨迹。`batchPlan` 按可用车辆、资质与任务条件分车，有限回溯不保证全局最优。`BatchPlanner` 只在确认后调用整批命令。`VehicleView` 按车辆展示在执行批次和历史记录，点击批次回到详情。
