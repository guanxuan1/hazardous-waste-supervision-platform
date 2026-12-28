# D-1零散工业废水 · hazardous-waste-supervision-platform

本仓库包含公众门户、七模块监管工作台与 Spring Boot 服务。当前是可在本机运行的业务演示环境，使用虚构企业和样本，不接收真实凭证或个人信息。

## 东莞调度大屏

双击 `启动东莞调度大屏.cmd` 或在工作台点击“调度大屏”，进入[全屏调度地图](http://127.0.0.1:18850/ims/#cockpit/screen)。点击右上角“全屏”可隐藏浏览器工具栏。大屏与原工作台共用权限和测试数据库，操作参考[地图使用说明](docs/东莞场景测试指南.md#调度大屏)。

## 东莞市离线测试版

双击 `启动东莞测试.cmd` 打开[系统门户](http://127.0.0.1:18850/)，登录后可查看授权业务。[测试指南](docs/东莞场景测试指南.md)包含登录方法、数量基准、月报核对和独立重测步骤。默认库 `data/dongguan.sqlite3` 与原演示库分开。底图为 OpenStreetMap 地理数据，50 家单位及业务记录均为虚构。

### 四端演示账号

在[登录框](http://127.0.0.1:18850/#login)选择一个端，系统自动填好账号和密码，点击“登录”。如需同时登录，打开[多端协作](http://127.0.0.1:18850/#collaboration)，每个窗口会预填对应账号。首次登录如出现个人资料，点“进入工作台”。

| 网页端 | 演示账号 | 固定演示密码 |
| --- | --- | --- |
| 产废企业端 | `demo01` | `12345601` |
| 处置企业端 | `demo05` | `12345605` |
| 环境分局端 | `demo02` | `12345602` |
| 产业中心端 | `demo08` | `12345608` |

以上为公开的虚构示例，仅用于默认本机东莞演示。其他人首次检出按[启动步骤](#启动)即可使用，无需复制数据库或口令文件。已有构建的工作目录请先停止旧预览，运行 `node scripts/workspace.mjs build` 后再启动。自行设置其他密码的账号仍用个人密码。司机小程序待接入，网页保留处置企业的调度和交接记录。

## 实验室危废算法试点

[模型说明、样例与回测](docs/lab-models.md) · [算法接口](docs/backend/lab-api.md) · [隔离验证](scripts/verify-lab.mjs)

从已构建的本地副本运行 `Start-preview.cmd -Port 18793 -Database .\data\lab-demo.sqlite3 -Landing forecast`。进入需求预测后可查看点位测算明细或测算全部待派预约。

## 团队开发

从[模块分工和 57 个页面入口](CONTRIBUTING.md)定位代码。每个模块独立维护菜单、页面和索引。已有页面的改动通常只需进入对应的 `pages/` 目录。参阅[三份方案功能核对与演示路径](prd/建设方案功能对照.md)。

[工作台与公告](ims/src/features/workspace/README.md) · [基础档案](ims/src/features/registry/README.md) · [源头溯源](ims/src/features/traceability/README.md) · [收运调度](ims/src/features/logistics/README.md) · [处置监管](ims/src/features/disposal/README.md) · [智能校验与监管](ims/src/features/supervision/README.md) · [运营分析](ims/src/features/analysis/README.md) · [平台管理](ims/src/features/platform/README.md)

## 启动

| 需求 | 操作 | 入口 |
| --- | --- | --- |
| 查看本机预览 | Windows 双击 `Start-preview.cmd`。已有构建产物时只需 Java 21 | [门户](http://127.0.0.1:8791/) · [工作台](http://127.0.0.1:8791/ims/) |
| 开发调试 | 双击 `start-dev.cmd` 或运行 `node scripts/workspace.mjs dev` | [开发门户](http://127.0.0.1:5175/) · [开发工作台](http://127.0.0.1:5175/ims/) |
| 重建后预览 | `node scripts/workspace.mjs preview` | [同源预览](http://127.0.0.1:8791/) |
| 检查菜单和页面 | `node scripts/check-pages.mjs` | 无需安装依赖。修改菜单后加 `--write` 同步模块索引 |
| 检查与构建 | `node scripts/workspace.mjs check` | 依次处理两个前端与 Maven 工程。在本地用例可用时执行测试 |
| 查看接口健康 | 预览运行后执行 `node scripts/smoke.mjs` | [v1 健康检查](http://127.0.0.1:8791/api/v1/health) |

新检出的源码需要 JDK 21、Node.js 22.12 或更新版本及 npm。首次构建需联网获取锁定依赖。工程已提供 Maven Wrapper。开发时门户监听 5175，工作台监听 5176，API 监听 18091，浏览器统一使用 5175。已完成构建且依赖未变时可用 `node scripts/workspace.mjs dev --skip-build`。保留运行窗口，按 Ctrl+C 结束。启动前检查对应端口未被其他服务占用。修改源码后应重建，直接双击预览会复用已有产物。

单独演练可使用新的数据库和端口。以下命令从仓库根目录执行。

```powershell
.\Start-preview.cmd -Port 8792 -Database .\data\practice.sqlite3 -NoBrowser
```

本机预览和开发环境默认使用东莞样本。[8791 收运调度](http://127.0.0.1:8791/ims/#cockpit/screen) 与 18850 都显示东莞全市地图。8791 使用 `data/preview-dongguan.sqlite3`，18850 的东莞启动脚本使用 `data/dongguan.sqlite3`，两套账号和操作记录各自独立。登录后按岗位读取所在库的数据。启动窗口会显示本实例的临时口令文件路径。

原园区库 `data/supervision.sqlite3` 保留在原处。需要核对旧记录时可显式指定 `-Database` 或开发脚本的 `WASTE_DB`。仅空库初始化，业务日固定为 2026-12-17。停止服务后备份完整 `data` 目录，恢复前确认不会覆盖后续记录。本机旧版归档和数据备份均不纳入 Git。

## 工程目录

| 路径 | 内容 |
| --- | --- |
| [frontend](frontend/) | React 与 Three.js 模块画廊、业务流程与公共资源 |
| [ims](ims/) | 工作台、路由和岗位、七大模块、共享查询与命令 |
| [backend](backend/README.md) | Maven 模块化服务、HTTP 契约、业务规则、SQLite 存取 |
| [prd](prd/总纲.md) | 功能范围、场景、验收条件 |
| [docs](docs/README.md) | 架构、开发规范、API、交付、验证结果 |
| [scripts](scripts/) · [deploy](deploy/) | 本地启动、构建、检查和容器配置 |

## 推荐演示

1. 进入[源头溯源](http://127.0.0.1:8791/ims/#traceability/PC-2612-086)，用批次编号、联单或回执反查来源与数量差异。
2. 在[产废申报与审批](http://127.0.0.1:8791/ims/#approval)新增申报。使用演示管理员依次完成审批、预约、派车、交接、签收和处置登记。
3. 进入[工单复核](http://127.0.0.1:8791/ims/#review)，查看核查记录、补充证据和复核结果。进入[综合驾驶舱](http://127.0.0.1:8791/ims/#cockpit)按园区和日期核对报表。

## 使用边界

首页从平台标志开场。向下滚动、上滑或按方向键，依次浏览平台介绍和七张模块卡片。点击“跳过开场”或直接访问 `/#modules` 可进入画廊。点选卡片或按回车进入模块。底部模块名可直接跳转，右上角“业务流程”可直达申报、交接、签收与回执。无法使用 WebGL 2 或系统开启减弱动效时，入口会自动改用静态卡片。

从门户右上角登录。未登录点击模块或打开工作台收藏地址时显示门户登录框。登录后按岗位和所属单位读取业务数据，退出后回到门户。点击姓名进入个人中心。

- 启用企业首次使用企业档案全称与登记的认证联系电话。建议立即修改密码。登录账号可单独修改，档案名称不变。
- 企业改密后在个人中心的“员工账号”添加工作人员。填写姓名和电话，选择岗位并设置初始密码。员工使用分配的账号登录，自行修改密码。
- 默认东莞测试、本机预览和开发入口提供[四端演示登录](docs/东莞场景测试指南.md#如何登录)。其他未改密的平台岗位仍使用随机长口令，重启后更新。Windows 默认保存在 `%LOCALAPPDATA%\WasteSupervision\platform-*.txt`，可用 `WASTE_INITIAL_DIR` 指定仅管理员可访问的目录。请勿将文件放入仓库、站点或对外共享。
- 工作台只显示当前选中的页面，可通过菜单和旧链接切换。滚动到页尾时仍停留在本页。平台仅限本机演示，联系电话取自企业档案，尚未接入外部认证、正式监管系统或外部模型。详情见[架构说明](docs/architecture.md)、[交付验证](docs/workflow/verification.md)和[容器说明](docs/workflow/deployment.md)。
