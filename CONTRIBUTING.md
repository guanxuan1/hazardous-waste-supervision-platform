# 团队协作与页面分工

在下表选择模块，点击模块名查看页面文件和本地预览链接。工作台有 58 个常规页面和一个收运调度大屏。页面目录按源码模块划分，顶栏和默认首页按[业务端](prd/门户与工作台.md#登录后的一级导航)生成。收运调度在工作台内全宽打开，通过二级导航切换调度驾驶舱、收运任务中心、智能调度中心和收运监管中心。业务菜单保留原有的四组八项入口。

| 模块 | 页数 | 建议分工与共用逻辑 |
| --- | ---: | --- |
| [工作台](ims/src/features/workspace/README.md) | 3 | 监管工作台首页、分类与闭环管理、系统公告。常规页面共用 `layouts/Workspace.tsx` 和 `layouts/Navigation.tsx` |
| [基础档案](ims/src/features/registry/README.md) | 10 | 档案总览、实验室改造、企业、产废点、设施、车、人、设备、废物、合同。跨页面复用的字段在 `registry/resources` |
| [源头溯源](ims/src/features/traceability/README.md) | 9 | 溯源总览、废水申报、试剂、画像、监测、申报、批次、联单、追溯。点位计算在 `monitoring`，批次详情和证据在 `traceability` |
| [收运调度](ims/src/features/logistics/README.md) | 1 | 预约、预测、任务、派车、交接、周计划、沙盘和司机反馈共用 [调度大屏](ims/src/features/analysis/screen/)。`logistics/domain` 放计算，`logistics/actions` 放办理操作 |
| [处置监管](ims/src/features/disposal/README.md) | 8 | 处置总览、收水与处理排放、签收、库存、处置、利用、凭证、去向。与调度共享批次状态和办理入口 |
| [智能校验与监管](ims/src/features/supervision/README.md) | 10 | 监管总览、风险线索、核算、计量、偏差、异常、预警、复核、抽查、执法。计量与工单记录分别维护 |
| [运营分析](ims/src/features/analysis/README.md) | 8 | 运营总览、废水平衡、驾驶舱、产废、收运、处置、风险、综合。每页选择指标，共用 `metrics.ts` 统计口径和明细组件 |
| [平台管理](ims/src/features/platform/README.md) | 10 | 平台总览、办事指南、协同、报送、运维、接口、模型、规则、权限、日志。运维引用设备档案字段 |

门户由 [首页](frontend/src/views/home/HomePage.tsx)、[导航和登录](frontend/src/components/layout/)、[业务流程与模块入口](frontend/src/features/portal/components/)、[画廊场景](frontend/src/features/portal/scene/) 组成。服务端按[模块与业务职责](backend/README.md)分工。申报、收运、处置和预警共用同一批次，改动状态流转时同步核对[业务验收条件](prd/监管业务.md)和[接口约定](docs/backend/api-contracts.md)。

## 第一次开发

准备 JDK 21、Node.js 22.12 或更新版本、npm 和 Git。首次启动会安装前端依赖并通过 Maven Wrapper 构建服务。每个工作目录默认使用各自的演示库。

```sh
git clone https://github.com/guanxuan1/hazardous-waste-supervision-platform.git
cd hazardous-waste-supervision-platform
git switch -c feat/logistics-dispatch
node scripts/workspace.mjs dev
```

打开[收运调度大屏](http://127.0.0.1:5175/ims/#cockpit/screen)。修改 [DispatchPage.tsx](ims/src/features/logistics/pages/DispatchPage.tsx) 时，无需改菜单或中央路由。模块索引中的预览链接使用 8791 端口，运行开发模式时换为 5175。端口和数据库可按[启动说明](README.md#启动)调整。

## 如何新增或迁移一个页面

1. 在 `ims/src/features/<模块>/menu.json` 的 `pages` 中登记页面标识与标题，例如 `{"id":"routeAudit","title":"路线复核"}`。顺序即显示顺序。保留已有标识，收藏和工作流链接依赖它。
2. 在同一模块的 `pages/RouteAuditPage.tsx` 默认导出 React 组件。标识首字母大写并加 `Page`，例如 `routeAudit` 对应 `RouteAuditPage`。路由自动发现并按访问需要加载，入口为 `/ims/#routeAudit`，可选的第二段是记录编号。
3. 页面私有的表单、组件和样式放在本模块。通用交互从模块公共文件引用。迁移已有 JS 页面时，使用同名 TSX 替代原入口，并核对岗位、计量单位、错误提示和导出。
4. 在仓库根运行 `node scripts/check-pages.mjs --write` 更新受影响的页面索引。`node scripts/check-pages.mjs` 会检查路由冲突、缺失和未登记的页面、门户引用和索引同步。新增一级模块时设置唯一的 `order` 和本模块的默认入口 `landing`，同步[门户目录](frontend/src/features/portal/content/catalog.ts)和本表。

```tsx
import type { View } from '../../supervision/operations'

export default function RouteAuditPage({ context }: View) {
  return (
    <section className="panel">
      <h2>{context.titles[context.page]}</h2>
      <p>当前批次 {context.pageId || '尚未选择'}</p>
    </section>
  )
}
```

## 共同维护的部分

- [导航与加载](ims/src/router/)负责路径识别、动态导入和加载失败提示。[工作台布局](ims/src/layouts/)管理导航、筛选、搜索和岗位切换。
- [公共控件](ims/src/components/operations/)提供既有表格、表单、弹窗、导出和事件清理。原有 JS 入口接收 `context` 并返回页面 HTML，动态文本先转义。React 页面使用组件属性与状态。
- [业务上下文](ims/src/features/supervision/operations.ts)、[请求层](ims/src/api/http/)和 [store](ims/src/features/supervision/stores/) 供全站共用。写操作带原快照版本，变更需同步核对受影响的其他模块。最终授权与数量校验由后端执行。

## 提交与联调

可按 `feat/模块-功能` 或 `fix/模块-问题` 开分支。一次合并请求尽量聚焦一个可验收的功能。说明影响的岗位、入口、相关接口和测试结果。涉及共享控件或跨模块流程时，邀请对应模块维护者一起验证。

关闭开发进程，运行 `node scripts/workspace.mjs check`。需要联调时启动 `node scripts/workspace.mjs preview`，在另一终端运行 `node scripts/smoke.mjs`。用演示库核对桌面和手机、直接打开和刷新页面、空态和权限不足等情况。按[项目测试归档约定](docs/workflow/git.md)，本机测试源码和数据库不会随仓库下载。干净检出可执行页面检查、前后端构建和只读冒烟检查。

参阅[前端约定](docs/frontend/README.md)、[后端约定](docs/backend/README.md)和[交付流程](docs/workflow/delivery.md)。
