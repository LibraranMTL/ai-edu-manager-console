# Android 学生端、教师端真机覆盖安装验收 / Physical-device acceptance

日期 / Date: 2026-12-09。设备 / Device: HUAWEI TAS-AL00，Android 12。

## 安装与数据保留

| 应用 | 覆盖前 | 覆盖后 | 状态 |
|---|---|---|---|
| Android教师端 | 0.1.5 / 6 | 0.1.7 / 8 | 已发布版本，真机覆盖安装成功 |
| Android学生端 | 0.6.38 / 108 | 0.6.39 / 109 | 原证书兼容候选，真机覆盖安装成功，未发布到官网 |

手机原学生端版本高于官网0.6.35/105，且原包缺少学业与成长读取器，因此构建递增候选109以覆盖升级。两端均使用 `install -r`，未卸载、清空数据或降级。原证书连续性已核验。应用UID、数据目录和首次安装时间前后一致；原配对均可使用，学生端在主机重启后通过原学生ID重新进入共享学生空间。未扩大设备或学生授权。此证据证明安装身份和实际连接保留，不等于对应用私有目录逐文件校验。

旧APK备份：`D:/AI-Education-Manager/backups/android-real-device-TAS_AL00-20261209-r1`。这不是手机私有应用数据的完整备份。

## 实际页面结果

- 教师端“成长规划”入口及菜单可用；首页独立“学前成长”“生涯导航”按钮已移除。
- 教师端、学生端：学前成长四标签均可打开；生涯导航五标签均从当前0.24.10主机载入，未再出现“主机暂不支持此模块或读取失败”。
- 教师端逐屏核对25个指标：1—23、37、38；24—36不在当前显示列表。观察周期90→30→90切换正常。
- 当前学生没有学前成长记录及已保存阶段/诊断报告：档案页无条目，报告页明确显示“主机尚无已保存的报告版本”。未创建样例材料、评分或报告。
- 学生端英文读取器实际显示英文指标、ANI维度和状态、项目规划级别及报告空态；原学生姓名保持原文。验证结束恢复中文，手机原输入法已恢复。
- Android相关及学生教师协作合同291项通过，正式发布/独立候选版本一致性检查通过。

## 已发现问题与验收边界

1. **英文界面尚未全量完成**：学生端底部五项导航、首页部分卡片标题/说明、主机连接状态仍有中文。教师端源码新增“成长规划”缺少英文词条，尚不能宣称该入口英文通过。此批只验证并记录该问题，未改变已发布0.1.7二进制。
2. 当前学生无历史报告，因此未验证已有报告正文打开、附件和语言；未人为生成真实学生报告用于测试。
3. 当前学生没有趋势检查点，因此验证了数据读取、指标范围和空状态，未在真机验证有历史数据的曲线连线效果。
4. 本次是同一台华为手机上两个独立应用的实际操作，未覆盖其他机型或Windows、云端全链路回归。
5. 学生0.6.39/109仍为本机兼容候选；官网及自动升级清单仍指向正式0.6.35/105。后续面向该手机的更新版本码必须大于109。

## 包与证据

学生候选APK：`AI-edu-manager-tablet-terminal-0.6.39-device-growth-0639-20261209-r1.apk`，3,323,009字节。

SHA-256：`7FF5D326E7C8915610F6ED0986C2178211E6B682F5A33251B99C55D56A6A98E1`。

原证书SHA-256：`42FF27472C21FD214C17A9DFB153DA0454489D4E2AD70CE823F3369118A5F1CB`；v1/v2/v3签名验证通过。

本机证据：`D:/AI-Education-Manager/acceptance/android-real-TAS_AL00-20261209`，包含安装身份、指标集合、页面检查JSON及截图。交付副本位于项目 `output/安卓真机验收_20261209`。

## English acceptance note

In-place installation and live growth/career read views passed on a Huawei TAS-AL00 running Android 12. Teacher 0.1.5/6 was upgraded to the published 0.1.7/8. Student 0.6.38/108 required an original-certificate forward candidate, 0.6.39/109, because a downgrade to stable build105 would not be appropriate. Both applications retained their UID, data path, initial installation timestamp and working host pairing. The shared student session was re-entered without changing permissions. This is not a byte-for-byte verification of private app data.

All four preschool tabs and five career tabs opened in each application. The teacher displayed exactly25 retained objectives, excluding24–36, and switched the observation window successfully. The student reader showed English objective labels, navigation dimensions/statuses, project milestones and empty-report messages. General English home/navigation translations remain incomplete; the teacher Growth Planning catalog entry is also missing. No historical report bodies or populated trend curves were exercised because the selected student has no saved versions or checkpoints. Student109 remains a local candidate; public downloads and auto-update manifests were not changed. Android/collaboration contracts:291 passed.
