# 系统架构与迁移说明

工程根同时承担仓库根的职责。公众门户、监管工作台各有自己的依赖锁、路由、构建入口。Java 模块化单体统一处理监管业务。工作台沿用参考项目的 `ims` 目录名，目录内只包含危废监管功能。

```mermaid
flowchart TD
  U[同源浏览器] --> P["/ 互动门户"]
  P --> I["/ims/#home 监管工作台"]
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
| 门户页面、动画和主导航 | `frontend/src/views/home`、`features/portal`、`components/layout`。专题、行业数据、企业名称未从参考工程引入 |
| `app.js` 导航、岗位、全局检索 | `ims/src/App.tsx`、`router/navigation.ts`、`layouts`、`features/supervision/stores` |
| 工作台首页与报表 | `ims/src/features/workspace` 与 `ims/src/features/analysis`。统计指标、范围计算和 Recharts 可交互趋势图独立维护 |
| 既有表单、地图、业务表格 | `ims/src/components/operations` 和 `features` 下的 JavaScript 业务模块。由 React 容器管理挂载、刷新和清理 |
| Python HTTP、业务事务、样本 | `backend/waste-bootstrap`、`waste-regulation`、`waste-contracts`。新服务无需启动 Python |
| 原 `/app.html#trace/编号` | `frontend/public/app.html` 保留查询串和散列，跳到 `/ims/#trace/编号`。原未版本化 API 客户端需切换到 v1 |

## 页面和业务边界

[工作台页面索引](../CONTRIBUTING.md)列出了每个模块的入口和共用逻辑。导航只预读各模块的 `menu.json`。路径通过菜单白名单匹配，`FeaturePage.tsx` 按路由加载已经登记的页面，未匹配的路径回到首页。顶部导航和公告独立于七组侧栏菜单。

首页、公告、运营分析和收运任务工作台使用 React 入口。工作台通过 `DispatchSession` 管理视图、当前批次与跨页勾选，和其他 41 个操作页共用 HTML 渲染组件，由 `OperationPage.tsx` 在限定的内容区域挂载和清理，弹窗、事件、表格和文件导出各有独立实现。后续可以逐页迁移到 TSX，保留原链接与操作上下文。

## 设计边界

- 同一个批次的签收、偏差预警、处置、更正及归档会共同改变记录。它们在同一业务域、同一次提交中执行。功能菜单和后端事务边界各自划分。
- 本地演示沿用 SQLite 以直接读取现有记录、版本、附件和审计链。参考项目中的 MySQL、Redis、统一身份、模型推理与监控平台未启用。切换生产库前需定义机构归属、并发模型、迁移校验及回退方案。
- 现有快照 API 适合小规模虚构数据，工作台在本地筛选、分页和导出。实际多机构使用前需改为服务端分权、按范围查询和分页。
- 初版保留在本机 `legacy/python-preview/`，与 Git、Docker 上下文及发布包隔离。当前运行库在 `data/`，静态站点无权直接读取该目录。
