# Android 学生端0.6.40正式发布 / Student0.6.40 release

日期：2026-12-09。版本：**0.6.40 / versionCode110**。包名：`com.qxmatrix.eduterminal`。

## 变更

- 补全英文首页卡片、底部及横屏导航、连接状态、加载和空数据提示；英文标题允许换行，避免窄屏截断。
- 英文快捷入口按当前界面语言定位对应面板，能力模型入口使用更名后的标签。
- 更新检查优先按界面语言选择中英文发布说明，并保留旧清单兼容。
- 固定界面文字与学生姓名、项目名称、任务正文和已有报告分开处理，原内容保持原文。
- 沿用原升级证书和包名，将版本码提升至110，可覆盖原105及本机观察到的108、109。

## 真机与数据保留

华为TAS-AL00 / Android12上，原学生端0.6.39/109通过`install -r`升级至0.6.40/110；未卸载、清空数据或降级。应用UID、数据目录及首次安装时间保持不变；原配对、当前学生及现有队列可用；22台主机设备的原授权范围逐项比对一致。安装后的APK从手机拉回，SHA-256与发布包一致。原升级证书v1/v2/v3验证通过。

最终签名包完成英文首页全页滚动检查，除原学生姓名外没有中文程序标签；快捷入口展开正确的英文面板。学前成长四标签、生涯导航五标签均实际读取主机0.24.10；手机旋转后的英文底部导航可用，并恢复原旋转设置。该手机低于840dp侧栏断点，未声称完成宽屏平板侧栏真机验收。

当前学生没有历史阶段/诊断报告，也没有可用于验证连线的趋势检查点；对应空态已验证，历史报告正文和有数据曲线不在本次验收结论中。已有主机报告正文仍保留原语言。私有数据目录无法在无特权备份条件下逐字节比对，保留证据为安装身份、实际连接/会话/队列、授权与存储代码未变更。共享会话过期时重新进入学生空间，无需重新配对或清空数据。

291项Android及学生教师协作合同、16项成长与本地化回归通过；服务器及操作端公网8文件完整哈希一致，精确暂存目录已清理。正式清单、源码、版本和APK哈希一致性检查通过。

## 文件与发布范围

- APK：`AI-edu-manager-tablet-terminal-0.6.40.apk`，3,327,105字节。
- SHA-256：`65D48D44B718816BF21696DF2FEB4300A123DE3F611946C23A408D9BCE280777`。
- 原证书SHA-256：`42FF27472C21FD214C17A9DFB153DA0454489D4E2AD70CE823F3369118A5F1CB`。
- [官网下载](https://www.greatbg.com/education/download.html) / [English downloads](https://www.greatbg.com/education/download-en.html)。
- [APK](https://www.greatbg.com/download/AI-edu-manager-tablet-terminal-0.6.40.apk)。
- 清单：`/download/edu-manager-version.json`及`/education/edu-manager-version.json`。
- 同步中文、英文学生手册及兼容的tablet手册；按APK→网页→清单顺序进行原子替换。
- ECS：`i-m5e6r68cl11nbh2y0o6z`，`cn-qingdao`。网站根目录`/www/wwwroot/123.56.83.50`。
- 回滚备份：`/var/backups/edu-student0640-20261209-r1`；成功后移除精确暂存目录`/tmp/edu-student0640-20261209-r1`。
- 本机旧APK与身份记录：`D:/AI-Education-Manager/backups/android-student0640-20261209-r1`。该文件夹不是手机私有数据完整备份。
- 详细真机证据：`D:/AI-Education-Manager/acceptance/android-student0640-TAS_AL00-20261209`。

其他端的安装包与升级版本保持不变，云应用无需因本次学生端界面修复重新部署。历史全端发布清单保留原状；本版本的独立记录见[发布JSON](android-student-0.6.40-release.json)。

## English

Student0.6.40/build110 completes the English home cards, navigation, connection and empty-state labels, fixes translated shortcut targets, and selects English update notes when English is selected. Original student/project names, tasks and existing report bodies are preserved. The original package and signing certificate are retained for in-place upgrades over builds105,108 and109.

The final signed APK passed an in-place upgrade and actual English home, shortcut, preschool and career read checks on Huawei TAS-AL00/Android12. UID, data path, initial installation time and existing device grants remained unchanged; pairing and the current student session worked. The installed APK was pulled back and matched the release hash. Rotated-phone navigation passed; the wide-tablet side rail, historical report bodies and populated trend curves were not exercised.291 Android/collaboration contracts passed. Install over the existing application without uninstalling or clearing data; re-enter an expired shared student session when needed.
