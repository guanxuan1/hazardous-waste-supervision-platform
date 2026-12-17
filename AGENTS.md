# 危废监管平台协作约定

先读 [产品总纲](prd/总纲.md)、所改功能的验收条件和 [项目架构](docs/architecture.md)。模块名称、计量单位、状态和编号应与同一业务链上的其他页面一致。

- 先从[团队分工和页面索引](CONTRIBUTING.md)定位对应模块。工作台的菜单和页面就近维护。调整入口后运行 `node scripts/check-pages.mjs --write` 并检查生成的索引。
- 公众门户位于 `frontend/`，监管工作台位于 `ims/`，共同遵循[前端规范](docs/frontend/README.md)。门户和其他模块保持生态绿视觉。收运调度沿用独立的雾蓝界面。工作台先保证当前对象、状态、办理权限和下一步清楚，再处理动画。门户同步检查桌面、触屏、键盘和减弱动态效果。
- Java 服务位于 `backend/`。修改流程前检查[后端规范](docs/backend/README.md)与[接口契约](docs/backend/api-contracts.md)。授权、状态流转、计量校验、并发控制和审计由服务端负责。
- 测试使用临时数据库。不得把真实凭证、个人资料、密钥或用户数据库加入仓库。构建产物由源码生成，不直接编辑。
- 按[交付流程](docs/workflow/delivery.md)自验，更新对应 PRD 和总纲。按独立职责拆分改动，提交前遵循[Git 规范](docs/workflow/git.md)。外部系统未开通前，应标记模拟、登记或待接入状态。
