# Android教师端0.1.8正式发布与真机验收

日期：2026-12-09。版本：**0.1.8 / versionCode9**。包名：`com.qxmatrix.eduteacher`。

## 修复

- 英文首页标题完整换行，基础设置、资料搜集上传、教育档案及其固定说明适配英文。
- 补全学生选择、标准年级、上传统计、采集和队列状态、布局及皮肤选项。只翻译标准年级名称，自定义年级与姓名保持原文。
- 成长规划标题与五项菜单、三类规划视图的标题、固定说明和空态适配英文；学前成长四标签与生涯导航五标签保持只读。
- 对话框使用专门的Close标签；阅读器的查看原文、阅读模式和复制反馈适配英文，原报告正文不改写。
- 手动检查更新直接刷新设置页结果，按界面语言读取发布说明，保留教师独立升级渠道。
- 另外补全190条固定的配对、上传、采集、分享、备份及安装更新反馈；在具体程序提示位置翻译固定片段，学生/项目名称、标识符、文件名及来源正文保持原文。

本次只发布教师包。学生端0.6.41/111、其他端版本、云服务及既有权限不变。共享界面源码的改进随本次教师包生效，没有替换同版本学生APK。界面语言、学习语言、报告语言继续分别设置，本次未生成新学生报告。

## 真机验证

华为TAS-AL00 / Android12，原教师0.1.7/8通过`install -r`覆盖升级到0.1.8/9。未卸载、清空数据或降级。原应用UID、数据目录、首次安装时间保持一致；原配对实际读取成功；主机22台设备的已有授权范围逐项比对一致。安装包从手机拉回后完整SHA-256与正式包一致。学生端仍为0.6.41。

最终签名包检查：英文折叠首页及上传、学生选择、教育档案的完整展开和滚动；成长规划五选项与关闭按钮；规划总览、选题建议、推荐比赛的只读视图；学前成长四标签、生涯导航五标签；英文设置选项和手动更新检查。当前学生的原始姓名、授权和既有档案保留，未上传样例或制造评分数据。

291项Android及学生教师协作合同、16项成长及本地化回归通过；全部学生练习进展的固定状态说明也在真机验证。服务器与操作端公网7个文件完整哈希一致，暂存目录已清理。固定词条和相邻字面量拼接的资源完整性检查通过。

未触发拍照、录屏、真实上传、清理删除、重新配对或错误恢复等有副作用操作；相关固定提示完成源码检查。当前学生没有历史阶段/诊断报告及有评分的连续曲线，本次验证对应空态，没有声称验证其历史正文或曲线连线。私有应用数据无法在无特权备份条件下逐文件比对，数据保留证据为原签名、覆盖安装身份、原配对、原档案读取和授权范围，以及存储/队列协议未改动。

## 文件与发布

- APK：`AI-edu-manager-teacher-terminal-0.1.8.apk`，1,975,420字节。
- SHA-256：`FC78637F1BD1FDA413200A62A3173F57C3C76CCE65C7636BA936950E17A717B7`。
- 原证书SHA-256：`1987F41D62C09282426FD92373633BEA4369D4ADAE697CD435D7CE982B581EC2`；v1/v2/v3验证通过。
- [正式APK](https://www.greatbg.com/download/AI-edu-manager-teacher-terminal-0.1.8.apk) · [官网下载](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html)。
- 双清单：`/download/edu-manager-version.json`、`/education/edu-manager-version.json`；同步中英文教师手册。
- ECS：`i-m5e6r68cl11nbh2y0o6z` / `cn-qingdao`，网站根目录`/www/wwwroot/123.56.83.50`。
- 服务器回滚备份：`/var/backups/edu-teacher018-20261209-r1`；手册旧验收说明更正备份：`/var/backups/edu-teacher018-manuals-20261209-r1`。成功后清理精确暂存目录`/tmp/edu-teacher018-20261209-r1`。
- 本机原APK和身份记录：`D:/AI-Education-Manager/backups/android-teacher018-20261209-r1`，该文件夹不是私有应用数据的完整备份。
- 真机截图及JSON证据：`D:/AI-Education-Manager/acceptance/android-teacher018-TAS_AL00-20261209`。

独立发布信息：[JSON](android-teacher-0.1.8-release.json)。旧0.1.7记录与APK保留，不覆盖已发布文件。

## English

Teacher0.1.8/build9 completes English home, student selection and standard grade captions, material statistics, layout/skin options, Growth Planning menus, planning headings and empty states. Dialog dismissal uses a dedicatedClose label. Reader controls and190 fixed pairing/upload/capture/sharing/backup/update feedback fragments are localized. Original names, custom grades, source text, identifiers and existing reports remain unchanged. Manual update results refresh in Settings and select release notes by interface language.

Original-certificate in-place installation passed on Huawei TAS-AL00/Android12. UID, data directory and initial installation time remained unchanged; original pairing worked,22 existing host device scopes were preserved, and the installed APK hash matched the release. The final package passed home scrolling, all five Growth Planning choices, three planning read views, four preschool tabs, five career tabs and the manual update check.291 Android/collaboration contracts and16 growth/localization regressions passed.

Real capture/upload/deletion/re-pairing operations, historical report bodies and populated trend curves were not exercised. Install over the existing app without uninstalling or clearing data. Other client binaries, including Student0.6.41, were not republished. See the releaseJSON for exact hashes and publication evidence.
