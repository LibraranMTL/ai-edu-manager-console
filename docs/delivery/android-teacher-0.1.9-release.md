# Android 教师端 0.1.9 与 r22 上传入口简化发布（2026-12-31）
新 Android 教师端 0.1.9（versionCode 10）进入原更新通道，原签名证书连续。0.1.8（versionCode 9）检测更新会提示 0.1.9。需先升级配套 Windows 主机至 0.25.4 r22 安全归档 v2；旧主机上传安全暂停。Windows、Android 两个学生端和 Windows 教师端均提供新的配套候选下载，其他原正式更新字段保持。
三端统一选择学生原始资料库、健康档案原始资料库及关联项目原始资料库，去除独立教育资料入口。自动识别及旧队列教育域兼容保留，未识别原件按既有安全归档规则处理。
代码快照 12e0f511daec7d8fc57452e5f5aecd17aead0b8f，主机 app.asar E662E1F789D50C20CA1CE48A11ADCEBE52820D76231111D801B6327866E7E8BD。
Windows 包未签名，新版 Android 两端签名验证通过。新包真实手机界面复测待设备重新连接，现场全量 G4 尚未完成。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| AI-edu-manager-console-Windows-0.25.4-0.25.4-corrective-r22-upload-simple-20261231.exe | 110791956 | 192415E0BCC34201BE30F54C0CAFB681E4373376239E8F8A159ED06D14E295DB |
| AI-edu-manager-console-Windows-0.25.4-0.25.4-corrective-r22-upload-simple-20261231.zip | 110801088 | DB17494BE8136E01E1BAD8DB008E7D39026CB6EAF8DFBA25CDFEDE3225937831 |
| AI-edu-manager-student-terminal-Windows-0.19.5-r22-upload-simple-20261231-Setup.exe | 87395853 | EB893B5C21876D2A9D142E3DDFDB01F425A17B2389C29303409C1D16C42A7CF2 |
| AI-edu-manager-student-terminal-Windows-0.19.5-r22-upload-simple-20261231.exe | 87084202 | 7F4F91928D56D44854BF9B0E36F39080A74E18649B9D7B728EB5B2640D84ACD5 |
| AI-edu-manager-tablet-terminal-0.6.42-r22-upload-simple-v2-20261231.apk | 3478657 | 89B7B6BEB39C5BCA6BFC502DC47B77E35C4C122459BD942A21F46B997448BBF7 |
| AI-edu-manager-teacher-terminal-Windows-0.1.3-r22-upload-simple-20261231-Setup.exe | 105718225 | CC9EC80EDF34363D64A826919B826DA73F4B7096930DA437988A00B347B4DD6E |
| AI-edu-manager-teacher-terminal-0.1.9.apk | 2094204 | E30E08A577EE0DA9FACC6916559786B8BB7A8586C93AA99C89C003CF7DD7E813 |

服务器回滚备份 /var/backups/edu-upload-simple-20261231。

复测：115 项中 113 通过、2 因环境条件跳过；实际新主机包归档组件 14 项中 13 通过、1 OCR 环境条件跳过。三个 Windows 构建均含新版健康资料库入口。两个 APK Dex 均验证保留健康源入口、移除独立教育选项。
