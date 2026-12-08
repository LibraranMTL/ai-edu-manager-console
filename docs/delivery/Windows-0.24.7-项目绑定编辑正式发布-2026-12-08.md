# Windows 主机 0.24.7 发布记录

日期：2026-12-08。版本码：288。正式版；Windows 包未进行 Authenticode 签名。

## 变更与验收

- 项目详情 → 项目资料中心 → 编辑项目：顶部新增“调整绑定学生”。沿用原有项目绑定保存接口，支持多选、撤销和保存；项目列表学生筛选只改变显示范围。
- 保存绑定后，项目登记及 `绑定学生.md` 索引与所选学生一致；保存绑定不会覆盖尚未提交的项目名称和策略草稿。没有移动项目目录或学生原件。
- 打包脚本已修正基线包版本沿用问题；正式运行时的 Electron 版本为 0.24.7，内部更新版本码为 288。
- 隔离合成档案完成增绑、解绑、索引及未保存字段检查；展开式候选完成 89 项中英文界面、冷启动和索引保持验收，0 个界面错误。Windows 专项测试通过 520 个测试文件；版本、翻译资源、下载页和清单检查通过。
- 安装版、便携版与 ZIP 的 253 个包内运行文件均与同一已验收运行时逐项一致，运行时 ASAR SHA-256：`ACE0731BC1A62EC23DBA1FB616FBB0BBF2C96B2DCD1B17C2F33221B0A306D355`。本轮未执行 NSIS 安装向导或真实用户数据覆盖升级；验收在独立档案中进行。

## 正式文件

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `AI-edu-manager-console-Windows-0.24.7-Setup.exe` | 104206089 | `0EA784F67B25AE099807BE0927D28869D5754A6C36A92CC2EAC1EA76ACE24675` |
| `AI-edu-manager-console-Windows-0.24.7.exe` | 103972446 | `EE40AB27E178AA3E4340D1D8138819B502D1C8741B9CE46D478DEE691EE529AB` |
| `AI-edu-manager-console-Windows-0.24.7.zip` | 164281394 | `694142E3A2C52A74B72EB21FA117AF27F77AD10B744756BA22006B024A5FB1F4` |

本地目录：`D:\AI-Education-Manager\acceptance\windows-0247-release-20261208\formal-package`。候选构建源提交：`3865ee8840ca795e149ab050bf068fbd26f1e058`。

## 服务器发布与回退

- 实例：`i-m5e6r68cl11nbh2y0o6z`，`cn-qingdao`；站点根目录：`/www/wwwroot/123.56.83.50`。
- 新文件位于 `/download/`；中文与英文下载页、手册及站点清单位于 `/education/`。客户端清单位于 `/download/edu-manager-version.json`。
- 发布前备份：`/www/backup/edu-windows-0247-20261208-r1`，包含被替换的六份页面、手册和清单。0.24.6 三种程序包未覆盖，SHA-256 与发布前一致；0.24.5 包也继续保留。
- 九份文件先上传到 `/tmp/edu-windows-0247-20261208`，远端 SHA-256 与本地逐项一致，JSON 与下载链接检查通过后再原子切换。发布后九条公网路径均返回 HTTP 200；六份小文件的公网正文哈希一致，三种包的公网 `Content-Length` 一致。暂存目录已清理，备份保留。
- [中文下载页](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html) · [正式安装包](https://www.greatbg.com/download/AI-edu-manager-console-Windows-0.24.7-Setup.exe)。
