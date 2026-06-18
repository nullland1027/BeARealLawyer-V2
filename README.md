# Be a Real Lawyer v2

一个使用 Wails 构建的本地律师案件管理桌面应用。案件以看板形式展示，支持状态流转、排序、文件引用和旧版数据导入。

## 技术栈

- Go 1.23
- Wails v2.11
- React 18 + TypeScript
- Vite 3
- dnd-kit

## 主要功能

- 创建、编辑和删除案件
- 按“等待接手、正在处理、已交付、已结案”管理案件状态
- 拖拽案件调整状态和顺序
- 在甘特图中按周或按月查看案件跟踪周期
- 未结案案件自动跟踪到今天，结案案件记录结案日期
- 为每个案件选择七种彩虹色之一作为甘特图进展条颜色
- 关联本地文件或文件夹，并使用系统默认应用打开
- 将文件夹拖入侧边栏快速创建案件
- 从旧版 JSON 文件导入数据
- 日间、夜间及跟随系统主题

## 本地开发

环境要求：

- Go 1.23 或更高版本
- Node.js 18 或更高版本
- Wails CLI v2.11

安装前端依赖：

```bash
cd frontend
npm install
cd ..
```

启动开发模式：

```bash
wails dev
```

构建桌面应用：

```bash
wails build
```

## 测试与检查

前端类型检查和生产构建：

```bash
cd frontend
npm run build
```

后端测试和静态检查：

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

案件数据保存在当前用户目录下：

```text
~/.be-a-real-lawyer/projects.json
```

保存时会先写入同目录临时文件，再原子替换正式文件。数据文件权限设置为仅当前用户可读写。应用仅保存文件路径，不会复制或上传关联文件。

修改 Go 侧公开方法或模型后，重新生成前端绑定：

```bash
wails generate module
```
