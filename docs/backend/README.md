# 服务端开发约定

采用 Java 21、Spring Boot 4.0.9、Spring MVC、Spring Security 和 Maven Wrapper。构建方式和运行参数见 [backend/README.md](../../backend/README.md)。

- `waste-contracts` 提供共享 Result 响应。只放跨模块公开的稳定契约。
- `waste-regulation` 按监管业务域组织。interfaces 映射请求和响应，application 编排命令和查询，domain 检查岗位、状态和计量约束，infrastructure 实现仓储。业务代码依赖领域端口，控制器不得直接执行 SQL。
- `waste-bootstrap` 负责服务启动、依赖装配、请求放行范围、错误处理和可选的静态预览。只运行 API 时无需前端构建。
- 写操作必须在同一事务内核对版本、验证授权和流程状态、写入历史、产生关联预警及审计、推进版本。失败整体回滚。称重使用吨，计算偏差保留三位小数，业务日期与操作时间分开记录。
- 已有库不得在启动时清空或反复写入样本。空库默认使用 `waste-regulation/src/main/resources/demo/dongguan.json` 的虚构样本。园区兼容测试显式指定 `WASTE_SCENARIO=park` 和独立库。扩展表结构需附迁移、兼容性检查和回退依据。

接口参见 [API 契约](api-contracts.md)。测试使用临时库，不在用户数据库上跑写入场景。
