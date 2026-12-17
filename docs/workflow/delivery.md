# 从需求到交付

1. 先在 [PRD 总纲](../../prd/总纲.md) 核对目标、角色、现状与验收条件。新增流程需列成功路径、失败分支和外部依赖。
2. 确认涉及的前端入口、动作、权限、接口版本、数量单位与持久化边界。旧 URL 仍需可用时同步定义重定向和撤回方式。
3. 开发阶段使用独立数据库。修改状态机时验证正确路径、错误岗位、冲突版本和事务回滚。界面验证桌面、手机、键盘、空态和失败重试。
4. 调整页面后执行 `node scripts/check-pages.mjs`，如修改了菜单则加 `--write` 同步各模块索引。在项目根执行 `node scripts/workspace.mjs check`。需要 Node 22.12+、npm、JDK 21。命令按锁文件重新安装依赖，会重建两个前端及 Maven 产物。先关闭开发进程。
5. 在有本地浏览器用例的环境执行 `node tests/dev.cjs`、`node tests/integration.cjs all`、`node tests/integration.cjs flow`。需要 Node 可解析 Playwright 且已安装 Chrome。测试自动建隔离库。启动预览后可执行 `node scripts/smoke.mjs` 进行只读检查。
6. 依照 [Git 约定](git.md) 核对变更。回写功能 PRD、架构、API 和验收记录。发布包排除用户库、个人配置、缓存和原始档案材料。容器交付参照[部署说明](deployment.md)。

## 回退

停掉待替换的服务，在工作目录外备份完整数据目录。只需恢复初版演示时可在本机 `legacy/python-preview` 中运行 `python -B launch.py --port 8792 --db <备份库副本路径>`。旧版默认在自己的目录建库，测试切换使用数据库副本。不要用旧备份直接覆盖有新记录的库。
