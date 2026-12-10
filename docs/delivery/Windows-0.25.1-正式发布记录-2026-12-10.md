# Windows 主机 0.25.1 正式发布记录（2026-12-10）

## 发布内容与边界

- ECS：`i-m5e6r68cl11nbh2y0o6z`，`cn-qingdao`；网站根目录 `/www/wwwroot/123.56.83.50`。
- 从已验收的 `external-ai-r6` 候选提升同一运行内容为正式版。安装器与便携版 SHA-256 与候选完全相同；ZIP 重新封装为不含候选标识的 EXE 文件名，解压后的 EXE 哈希仍与候选相同。未在发布时重新编译运行代码。
- 本轮发布 Windows 主机 0.25.1（版本码 292），保留 Windows 0.24.10 三种下载包作为回退。同步两处在线版本清单、中英文下载页和主机手册。线上原有 Android 学生端 0.6.42、Android 教师端 0.1.8、安卓单机版 1.3.12 等版本字段保持不倒退。
- Kimi Work 真实客户端测试按用户要求跳过。本机 MCP 握手通过，不等于 Kimi 对话实际调用通过。千问办公和豆包电脑版的新增档案改写、豆包工作模式仍需独立客户端验收。Windows 安装器和便携包均未进行 Authenticode 签名。

## 验收依据

- 完整 Windows 回归 525 个测试文件通过，严格英文界面审计 0 错误。记录：`D:\AI-Education-Manager\acceptance\external-ai-20261210\windows-tests-r5-audit-all.log`。
- 候选安装器与便携运行时的 248 个文件完全一致。实际隔离覆盖升级 0.24.10 → 0.25.1，系统安装登记和隔离界面显示 0.25.1；随后安装 0.24.10 回退，原安装程序哈希和正式用户目录时间戳保持一致。记录：同目录 `installed-r6.json`、`rollback-r6.json` 及 `verify-installer-r6.log`。
- 中文和英文下载页及主机手册、两处清单的公网 GET 均返回 200，正文 SHA-256 与本地发布文件一致。三个 0.25.1 包和旧 0.24.10 安装包的公网 HEAD 均返回 200 且长度正确。

## 正式文件

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `AI-edu-manager-console-Windows-0.25.1-Setup.exe` | 100392814 | `9189DD427DF05EB9BEB23DD336DB1FCA2D0206FC9F3F7E2C71200B6507B3459E` |
| `AI-edu-manager-console-Windows-0.25.1.exe` | 99750982 | `D653300FF613F483E614CF30BC585B1A1F25337E07CDAED8275AF39716116A63` |
| `AI-edu-manager-console-Windows-0.25.1.zip` | 99751198 | `6BE4E2E31C93D597292C5809B54FB8175AF1E2F7777484FD6551871324BCF0B3` |

下载地址：[中文下载页](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html)。安装包路径为 `/www/wwwroot/123.56.83.50/download/AI-edu-manager-console-Windows-0.25.1-Setup.exe`；其余两个包位于同目录。

## 发布操作

- 上传临时目录：`/tmp/edu-win0251-20261210-r6-promote`；切换前逐项核对 8 个上传文件的 SHA-256、JSON 格式和页面下载引用。
- 旧线上页面、手册和清单备份：`/www/backup/edu-win0251-20261210-20261210155450`。新包不存在旧版覆盖；回退时恢复该备份并使用保留的 0.24.10 包。
- 通过同目录临时文件和原子改名依次放置二进制、页面及两处清单；现场核对文件权限 `0644 root:root`、哈希与旧回退包存在。
- 公网下载页面和版本清单内容抓取副本保存在 `D:\AI-Education-Manager\acceptance\external-ai-20261210\public-after-release`。
