<h1 align="center">Be a Real Lawyer · 律师工作台</h1>
<p align="center">把案件文件夹拖进侧边栏，从接手到结案，用一张看板跟踪进度。</p>
<p align="center">Wails 2.11　·　Go 1.23　·　React 18　·　TypeScript</p>
<p align="center"><a href="LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-B42318" alt="MIT + No Claude · MITNC-1.0"></a></p>

## 从一个案件开始

| 工作 | 操作 |
| --- | --- |
| 建立案件 | 将文件夹拖进侧边栏，或手动新建案件 |
| 更新进度 | 在「等待接手」「正在处理」「已交付」「已结案」之间拖动卡片 |
| 整理材料 | 关联文件或文件夹，直接用系统默认应用打开 |
| 迁移数据 | 从旧版 JSON 导入案件 |

[切换到 gantt 分支](https://github.com/nullland1027/BeARealLawyer-V2/tree/gantt) 查看甘特图和图片转扫描 PDF 功能。

看板支持拖动排序，界面可使用日间、夜间主题或跟随系统。

## 本地开发

开发环境

- Go 1.23 或更高版本
- Node.js 18 或更高版本
- Wails CLI v2.11

安装前端依赖

```bash
cd frontend
npm install
cd ..
```

启动开发模式

```bash
wails dev
```

构建桌面应用

```bash
wails build
```

## 测试与检查

前端类型检查和生产构建

```bash
cd frontend
npm run build
```

后端测试和静态检查

```bash
go test -race ./...
go vet ./...
```

由于 Go 使用 `embed` 打包 `frontend/dist`，全量 Go 测试前应至少执行一次前端构建。不要同时运行前端构建和 Go 测试，否则 Vite 清理输出目录时可能导致嵌入文件暂时缺失。

## 项目结构

```text
.
├── app.go                   # 暴露给前端的 Wails API
├── main.go                  # 桌面应用配置和启动入口
├── internal/
│   ├── handlers/            # 案件和文件业务逻辑
│   ├── models/              # 数据模型
│   └── repository/          # JSON 持久化
└── frontend/
    ├── src/components/      # 看板、弹窗、侧边栏和设置界面
    ├── src/hooks/           # 案件、主题、文件拖入和提示状态
    └── wailsjs/             # Wails 自动生成的前后端绑定
```

## 数据存储

案件数据保存在当前用户目录下

```text
~/.be-a-real-lawyer/projects.json
```

保存时会先写入同目录临时文件，再原子替换正式文件。数据文件权限设置为仅当前用户可读写。应用仅保存文件路径，不会复制或上传关联文件。

修改 Go 侧公开方法或模型后，重新生成前端绑定

```bash
wails generate module
```

## 许可

本项目原创内容采用 [MIT + No Claude（MITNC-1.0）](LICENSE)。第三方依赖与素材沿用各自的许可。
