# 本机容器预览与持续构建

门户、监管工作台和版本化 API 由一个 Java 21 进程提供。Compose 只在宿主机回环地址发布端口，适用于本机演示。演示账号与业务凭证不能用于正式监管。不要将该服务转发到公网。

首次启动会增量创建账号表。容器中未改密平台岗位的临时口令在 `/var/lib/waste/private`，由运行服务的用户读取，重启后会更新。保管数据卷时须同时保护口令文件。

## 启动

在已安装 Docker Engine、BuildKit 和 Compose v2 的环境中，切换到含 `compose.yaml` 的 `waste-supervision` 目录。Windows 上的 Docker Desktop 需启用 Linux 容器。首次构建会拉取 Node、Temurin 镜像，并下载 npm、Maven 和系统依赖。

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

默认打开 [公众门户](http://127.0.0.1:8791/) 或 [监管工作台](http://127.0.0.1:8791/ims/#registry)。[健康检查](http://127.0.0.1:8791/api/v1/health) 返回的 `code` 应为字符串 `"0"`，`data.app` 应为 `waste-supervision`。还可依次访问 `/ims/#traceability`、`/ims/#dispatch` 和 `/ims/#alerts`，从工作台返回门户，核对地图与图标能否加载。

本机其他预览若已使用 8791，可在同一 PowerShell 窗口为 Compose 更换宿主端口，再访问 `http://127.0.0.1:8792/`。容器内端口和监听参数无需变更。

```powershell
$env:WASTE_HTTP_PORT = '8792'
docker compose up -d --build --wait
```

## 运行边界与数据

- `deploy/Dockerfile` 分别对 `frontend` 与 `ims` 运行 `npm ci`、严格类型检查和 Vite 构建。Java 构建使用 `backend/mvnw` 与已校验的 Maven ZIP。最终镜像仅复制两个静态产物目录和 `waste-bootstrap.jar`。
- 容器以 UID 10001 运行。显式启用容器模式后，Spring 在容器网络中监听 8791。宿主映射固定为 127.0.0.1。原生启动仍应保留回环监听。共享库加载和临时文件使用容器内的 `/tmp`。
- 独立命名卷 `demo-data` 保存 `/var/lib/waste/supervision.sqlite3` 和对应日志文件。启动时服务使用内置演示样本初始化空库，未挂载项目下的本机数据库。单实例使用该卷，避免多个进程同时写入。
- 构建上下文按 `.dockerignore` 只接收列明的源码、版本锁和静态资源。旧版脚本、工作区数据库、安装目录、编译缓存、环境配置和测试目录均不参与镜像构建。正式密钥不得放入前端代码或各模块的资源目录。
- 需要排查启动失败时检查 `docker compose logs --tail 100 preview`。先确认宿主端口未占用，再核对数据卷归属、依赖下载与健康检查。浏览器使用 127.0.0.1 或 localhost 访问。

## 停止与更新

```sh
docker compose down
```

此命令保留命名卷。更新源代码后重新运行启动命令可重建容器。请保持 Compose 项目名不变，以便复用原卷。恢复数据前先停止服务并备份整个卷，避免只复制 SQLite 主文件。

## Jenkins

使用本目录作为仓库根目录，选择声明式流水线并指向 `Jenkinsfile`。构建节点需具备 Docker 和 Compose v2 权限，支持 Linux 镜像。流水线仅验证 Compose 配置并构建本地镜像，不运行容器、推送镜像或改动已部署服务。测试源码按项目约定可留在本地，因此镜像构建不依赖本地测试目录。维护者在含测试的开发副本内另行运行各子项目测试。
