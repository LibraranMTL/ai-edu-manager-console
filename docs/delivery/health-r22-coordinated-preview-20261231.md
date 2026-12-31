# r22 健康管理五端配套预览发布（2026-12-31）

主机、Windows/Android 学生端和 Windows/Android 教师端统一使用健康采集接口 v2。正式版本自动更新字段保持原值，官网增加配套预览入口。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| AI-edu-manager-console-Windows-0.25.4-0.25.4-corrective-r22-health-location-fix-20261229.exe | 110710122 | F5F96CA368CC01603ACB6B3E4D1A6F054132639BBC3FC81557CE20FCF4F45A4C |
| AI-edu-manager-console-Windows-0.25.4-0.25.4-corrective-r22-health-location-fix-20261229.zip | 110717651 | D75ACD739527530F4C671DE5BEFD5F3AAC575FE007F10DA3164F8A6929C60266 |
| AI-edu-manager-student-terminal-Windows-0.19.5-r22-health-g3-20261228-Setup.exe | 87396978 | 62362E80E961BFD113890F50EE6A311E0145E934F949875B17FBED44792D399B |
| AI-edu-manager-student-terminal-Windows-0.19.5-r22-health-g3-20261228.exe | 87085256 | 22566E0F2C0C3A5C2EC0186D168585F2FC88D6B29A0651D43087C9B5BA5559DF |
| AI-edu-manager-tablet-terminal-0.6.42-r22-health-g3-20261228.apk | 3478657 | A7316F59B87DDD45BC516085A09C2DF9A13F380452875F6B68504A8C3F4D473F |
| AI-edu-manager-teacher-terminal-Windows-0.1.3-r22-health-g3-20261228-Setup.exe | 105717986 | 34D87B8160EDB5AF427385C916BDD53A346555F99EDF8F00D22E206AD1A1FF4A |
| AI-edu-manager-teacher-terminal-0.1.8-health-g4-receipt-20261229.apk | 2094204 | 13240356FB8C5279FDFA036E63345E1B38E8BDFDBABB27958FF54F15B906F7D6 |

## 验收与限制

- 源码104项，102通过、2环境条件跳过；提取实际主机包归档组件14项，13通过、1 OCR环境条件跳过。真实回环网络验证主机与四终端角色共归同一健康原件及指标，分域、权限、异常保留、去重和适龄联动。
- 前次 Android 学生与教师真实手机局域网采集和授权恢复通过，Windows 两端 G3 安装升级有记录。本轮尚未完成全量独立设备跨公网 G4 验收。
- 12月31日 r22 两小时238次采样无无响应或退出。APK签名证书连续；Windows包未签名。生产云端专家服务升级未包含。
- 源码分支 release/health-r22-coordinated-20261231 提交 4a1022ea14e0d4c43e4ebc97c27f8d53aaa52d70；候选原始源码审计 85407017b5260363ae1527b676b3b11e24f3763c，内容 SHA-256 540B4750F62CD2BC8E8B62091AF4923EF7AAEE59D2983744D1450952C6C652B9 与构建审计一致。公开源码快照排除本地私人验收资料。

备份 /var/backups/edu-coordinated-r22-20261231。
