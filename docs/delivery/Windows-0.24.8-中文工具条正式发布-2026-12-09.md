# Windows 主机 0.24.8 发布记录

日期：2026-12-09。版本码：289。正式版；Windows 包未进行 Authenticode 签名。

## 修复与验收

- 中文快捷工具条默认宽度由 288 像素调整为 360 像素，移除小于 350 像素时隐藏“项目”的规则；“AI设置”图标由 8 像素增至 16 像素，按钮点击区域增大。
- 隔离 Windows 运行时中，中文“项目”与“AI设置”均可打开对应弹层；英文工具条也无裁切。使用同一份合成档案先启动 0.24.7，再启动 0.24.8，确认新版本入口可见，档案原文 SHA-256 不变。
- 类型检查、翻译审计和 Windows 全量测试通过（520 个测试文件）。安装版、便携版和 ZIP 的 253 个运行文件均与同一已验收运行时一致；运行时 ASAR SHA-256 为 `86FCAB099CD227871CB2510374A3CD0F87CAA083E51EA9EFFD2D4D07322EB0B3`。构建源提交：`51fe0aa9117e352fd2799fea1d50bc6d035ca5e1`。
- 本轮未执行 NSIS 安装向导或真实用户数据覆盖升级；升级验收使用隔离合成档案。旧的通用打包脚本仍保留低于已发布运行时大小的 21 MiB ASAR 上限；本版沿用上一正式版已验收运行时进行完整源码重建及三种格式的同源封装。

## 正式文件

本地目录：`D:\AI-Education-Manager\acceptance\windows-0248-release-20261209\formal-package`。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `AI-edu-manager-console-Windows-0.24.8-Setup.exe` | 104203318 | `A018776B96AF6BD195FEA1E678FAC5B1685B50CDE725DBFBF69E6FBBB6D85F60` |
| `AI-edu-manager-console-Windows-0.24.8.exe` | 103969674 | `21D62EB6404A7C761D67253D2AD42E95CB5F9E91CDB48316E6AAE66F8C2E9874` |
| `AI-edu-manager-console-Windows-0.24.8.zip` | 164279874 | `3A09D62F013635CD4B9CB43AFFA7B429C0D048C1AB0605E27781BBC6AB88F5B8` |

## 服务器发布与回退

- 阿里云实例：`i-m5e6r68cl11nbh2y0o6z`，区域 `cn-qingdao`；站点根目录：`/www/wwwroot/123.56.83.50`。
- 新包放在 `/download/`；中英文下载页、手册和站点清单放在 `/education/`；客户端清单仍为 `/download/edu-manager-version.json`。
- 发布前备份：`/www/backup/edu-windows-0248-20261209-r1`，包含被替换的六份页面、手册和清单。八份不同的上传文件先放入 `/tmp/edu-windows-0248-20261209-r1`，逐项比对 SHA-256，再以同目录临时文件原子切换九个公开路径。暂存目录已清理，备份保留。
- 九个新路径的公网 HTTPS 均返回 HTTP 200；六个小文件的公开正文哈希与本地一致，三种包的公开 `Content-Length` 与本地一致。0.24.7 三种回退包返回 HTTP 200，服务器 SHA-256 与发布前一致。
- [中文下载页](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html) · [正式安装包](https://www.greatbg.com/download/AI-edu-manager-console-Windows-0.24.8-Setup.exe)。
