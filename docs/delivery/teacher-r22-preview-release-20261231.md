# 教师端 r22 健康协作预览发布（2026-12-31）

适用于主机 0.25.4 r22 并具备健康安全归档接口 v2 的测试环境。旧 0.25.4 公开主机无法完成学生资料归档探测，自动更新仍使用原正式入口。Windows 教师端 0.1.3 r22 G3 为未签名安装包，Android 教师端 0.1.8 G4 回执修正版沿用原签名证书。覆盖安装前备份并保留原配对、授权和队列。

| 客户端 | 文件 | SHA-256 |
|---|---|---|
| Windows 教师端 | AI-edu-manager-teacher-terminal-Windows-0.1.3-r22-health-g3-20261228-Setup.exe | 34D87B8160EDB5AF427385C916BDD53A346555F99EDF8F00D22E206AD1A1FF4A |
| Android 教师端 | AI-edu-manager-teacher-terminal-0.1.8-health-g4-receipt-20261229.apk | 13240356FB8C5279FDFA036E63345E1B38E8BDFDBABB27958FF54F15B906F7D6 |

- 预览源码分支 release/teacher-r22-20261231，提交 d4a895a。Windows 候选构建基线 fdedac093a795aafc6d9ead9e53a54fdea317042，Android 包为后续 G4 回执修正版。
- 本次重新执行教师端合同、Windows 队列与授权专项 21 项全部通过。Android APK v1/v2/v3 签名验证通过，证书 SHA-256 与原 0.1.8 一致。
- 预览提供教育/健康域选择、健康资料归档探测、持久队列、回执和指标发布状态。旧主机缺少新版接口时保留原件。G4 全量跨网络现场验收和 Windows Authenticode 签名仍未完成。

官网中英文下载页新增独立预览入口，版本清单增加 teacherR22Preview 元数据，所有现有正式版本号和自动更新 URL 保持一致。

- https://www.greatbg.com/education/download.html
- https://www.greatbg.com/education/download-en.html
- https://www.greatbg.com/download/AI-edu-manager-teacher-terminal-Windows-0.1.3-r22-health-g3-20261228-Setup.exe
- https://www.greatbg.com/download/AI-edu-manager-teacher-terminal-0.1.8-health-g4-receipt-20261229.apk
