# AI教育管家

[English](README.md) | **简体中文**

**把学生资料、学习过程与项目成长连接起来。** AI教育管家面向家庭、学生与教育工作者，将学生档案、学习资料、项目知识、学习报告和受支持的 AI Agent 汇聚到同一套协同工作空间。可用 Windows 主机连接学生端和教师端，也可在 Android 设备上独立运行单机版。

[官网入口](https://education.robogala.com) · [中文下载页](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html) · [版本清单](https://www.greatbg.com/download/edu-manager-version.json) · [发布记录](https://github.com/LibraranMTL/ai-edu-manager-console/releases)

## 产品亮点

- **围绕学生和项目组织资料。** 原始材料、学习事件、知识点、项目成果和报告保持明确关联，便于持续追溯。
- **让资料从采集进入后续行动。** 智能收件箱可复用已核验分类结果，为符合条件的资料自动归类和投递，并保留处理回执。
- **自动处理有边界。** 来源、学生、项目和权限随处理过程核验；可恢复的技术异常自动续接，归属真正不明时集中复核。
- **AI Agent 可控接入。** 通过主机受控连接 WorkBuddy、Codex 等支持的 Agent，按授权学生和项目处理任务。
- **多端按场景组合。** Windows 主机可协同 Windows/Android 学生端和 Android 教师端；Android 单机版也可独立运行。
- **本地工作空间与云能力并用。** 已有档案和受支持的本地功能可在本机使用；联网模型、课程同步和云服务按各自网络条件运行。

## 版本与产品线

| 版本 | 当前正式版 | 主要用途 |
| --- | --- | --- |
| Windows 主机 | **0.24.5** | 管理学生、资料、项目、Agent、报告和连接终端 |
| Windows 学生端 | **0.19.3** | 连接主机采集资料并使用学生工作台 |
| Android 学生端 | **0.6.34** | 上传或分享资料，查看主机提供的内容 |
| Android 教师端 | **0.1.5** | 选择学生与项目，采集资料并查看主机记录 |
| Android 单机版 | **1.3.9** | 在 Android 设备独立管理学生知识空间 |

各端版本独立更新。下载中心提供当前安装包及可用的历史版本。Windows 程序尚未签名，安装前请核对下载来源和版本清单中的校验值。

## 主要功能

### 学生档案与学习支持

- 创建或接管学生档案，按学生范围整理学习资料。
- 将学习事件、资源、知识点、成长模型、项目和报告与相应依据关联。
- 使用学习卡片、学习行动和精选课程，查看已发布的教育档案。
- 生成并导出受支持的报告和教育内容，便于复核与沟通。
- Windows 专注模式可设置应用和网页规则，支持更有结构的学习环境。

### 资料采集与智能收件箱

- 导入文档，采集照片、屏幕、录音及获准来源的 AI 对话。
- 接入资料来源，按学生、项目和授权范围处理。
- 复用已核验的分类结果，对符合条件的资料自动投递并保留回执。
- 对提取、分类、执行和投递核验中的可恢复异常自动续接，并限制重试范围。
- 按策略回收已确认的内部任务和真实空资料，同时保留用户原件和有效证据。
- 将真正的主体歧义和业务决定集中到收件箱复核。

### 项目空间与可复用知识

- 在项目空间组织文件、研究、笔记、里程碑、选题和交付成果。
- 关联学生与授权项目，在对应语境中查看项目知识和报告。
- 在可信节点之间按明确授权范围开展知识协作。
- 资料流转时保留来源和项目背景，便于回溯和复用。

### 有授权边界的 AI Agent

- 通过主机受控接口连接 WorkBuddy、Codex 等支持的 Agent。
- 分别检查安装、登录、权限和自动派发状态。
- 按学生与项目授权范围执行任务，启用辅助处理前可核对操作。
- 由教育管家负责学生档案、资料归属和结果投递，Agent 在授权范围内辅助处理。

### 主机、学生端、教师端与单机版

- Windows 和 Android 学生端可与 Windows 主机配对，按授权范围采集或访问资料。
- 教师端采集时选择具体学生及获准项目。
- Android 单机版支持本地资料采集、OCR、精选课程、项目、加密备份和联网激活。
- Windows 主机与 Android 单机版可在付款并提供邮箱后，通过邮件接收激活码。支持的旧授权方式和许可证文件导入继续保留。

### 本地数据与恢复

- 选择并授权应用使用的资料存储位置。
- 创建加密备份并按需恢复，换设备时使用对应的迁移流程。
- 通过任务状态、处理回执和恢复结果查看已完成事项与待处理问题。

## 安装与首次使用

### Windows 主机

1. 从[中文下载页](https://www.greatbg.com/education/download.html)下载 Windows 主机安装版，也可选择便携 EXE 或 ZIP。升级前退出旧版并备份状态。
2. 运行安装包并启动 AI教育管家。程序尚未进行 Authenticode 签名，安装前请核对官网来源与[版本清单](https://www.greatbg.com/download/edu-manager-version.json)中的文件哈希。
3. 付款后留下联系邮箱，激活码将通过邮件发送。在“系统设置 → 基础设置 → 许可证授权”输入激活码并联网激活；同一设备可恢复已有激活。
4. 新建或接管学生档案并选择资料位置。如需 Agent 辅助处理，配置并授权受支持的 Agent。
5. 在资料收件箱添加获准来源，核对来源和学生范围后按需启用自动处理。通过任务和收件箱查看进度、回执及待判断事项。

[Windows 主机使用手册](https://www.greatbg.com/education/windows-host-manual.html)

### 学生端与教师端

1. 从下载中心安装 Windows 学生端、Android 学生端或 Android 教师端。
2. 启动 Windows 主机及其终端服务，按对应手册完成设备配对。
3. 学生端先建立正确的学生会话，再上传或查看资料。教师端采集时选择学生和已授权项目。

[Windows 学生端手册](https://www.greatbg.com/education/windows-student-manual.html) · [Android 学生端手册](https://www.greatbg.com/education/android-student-manual.html) · [Android 教师端手册](https://www.greatbg.com/education/android-teacher-manual.html)

### Android 单机版

1. 下载并安装正式签名 APK。升级前制作加密备份，使用相同证书签名的正式版可覆盖升级。
2. 付款后留下联系邮箱，激活码将通过邮件发送。首次启动时联网输入或扫描激活码。
3. 选择并授权长期保留的本机目录，创建或接管学生档案，并按需配置受支持的 Agent。

[Android 单机版手册](https://www.greatbg.com/education/android-standalone-manual.html)

## 开发

Windows 主机基于 Electron 与 Vite。在仓库根目录执行 `pnpm install` 和 `pnpm dev`。Windows 检查可运行 `pnpm typecheck` 和 `pnpm test:windows`。正式发布与各平台打包需完成对应的构建及验收。历史变更见 [CHANGELOG.md](CHANGELOG.md)。

## 开发与维护

Bao Xiaowen · Shuyuan Bao · Shu Yuan Robert Zhao · Shuyang Bao · Lily Zhao
