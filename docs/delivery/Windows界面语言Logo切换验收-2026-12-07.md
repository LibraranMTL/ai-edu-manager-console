# Windows 界面语言 Logo 切换验收

## Summary

2026-12-07：已实现并验证。切换界面语言时，简体、繁体中文继续使用原中文 Logo；英文、法文、西班牙文、日文、韩文、越南文、马来文立即使用用户指定的纯英文 ROBOGALA Logo。刷新英文界面后保持英文 Logo。用户资料、中文学习内容与学习/报告语言继续保持原有设置。

## Environment

Windows 本机 Electron 展开式候选，版本标记 `0.24.6-locale-logo-final`，版本码 287。使用候选外新建的未激活隔离 QA 档案，不读取生产许可证，不安装程序。Browser plugin not available，采用仓库已有 Electron + Playwright 验收流程；同时检查桌面窗口和 CSS 668×796 窄窗口展开侧栏后的 Logo。

## Changes Verified

- 原图：`D:\群星矩阵文件\企业LOGO\微信图片_20260618110328_480_5.png`，1024×272，原样复制到 `public/brand/robogala-wordmark-en.png`，保留透明度、比例和原始字节。
- 原图、新资源及包内图片 SHA-256 一致：`da838c0e3c8c832320e0f251a6ceacf4894bcc0000a0f760c02f7302b7ce1200`。
- `src/brand-assets.ts` 依据界面语言选择资源，中文语系（包括 zh-CN/zh-TW）使用原图，其余语系使用英文图；主界面直接跟随已有语言状态重绘，无需重启。
- 原有圆形图标和 Logo 的 contain 显示方式保持，英文词标无裁切、拉伸或超出父容器。
- 将英文图片纳入必需资源清单，避免后续构建漏包。

## Checks

| 检查 | 结果 |
| --- | --- |
| 页面身份、非空页面、无框架错误覆盖 | 通过；Windows 主界面与语言选择控件实际可用 |
| 9 种界面语言即时切换 | 全部通过；zh-CN、zh-TW 使用中文图，其余 7 种使用英文图 |
| 图片真实加载与尺寸 | 全部通过；naturalWidth 大于零，object-fit 为 contain，图框位于父容器内 |
| 英文刷新保持、窄屏截图 | 通过 |
| 页面和控制台错误 | 均为零 |
| 类型检查、Vite 构建 | 合并前及合并后完整构建通过 |
| 相关回归 | 19 项通过；原业务值及资料隔离契约保持 |
| 本地化及打包资源严格审计 | 零错误 |

## Interaction Loop

完整工作区 → 系统设置 → 基础设置 → 依次选择全部 9 种界面语言 → 检查当前语言状态、Logo src、替代文字、真实加载尺寸和布局 → 切回英文并刷新 → 缩小窗口、展开侧栏 → 再次检查和截图。验证过程中使用隔离档案，不处理用户资料。

## Evidence

- 功能提交：`642b4b6`；代码合并提交：`50c296c720014d358c0cb27c0cfcc85bf21fce3a`。从合并提交重建并重复上述界面检查。
- 候选目录：`D:\AI-Education-Manager\acceptance\windows-host-language-logo-20261207-final`。
- ASAR SHA-256：`eaec81545fed4e4718d2effdc905175ce72ca6d329fca8ff22c23081f456e8c7`。
- 源码清单摘要：`bf2c91962cd69240de53036cb5a07f37cc540164dbe5630a5654c2368a18f101`，与合并前已验收源码一致。
- 验收 JSON、截图、构建及审计记录：`D:\AI-Education-Manager\acceptance\windows-host-language-logo-tests-20261207\evidence-final`。

## Commands

`build-english-host-candidate.cjs --full-host-english`、仓库原生 Electron Playwright 流程、`audit-host-localization.cjs --strict`、`audit-windows-resources.cjs --strict --packaged-root`，以及 19 项关联回归。

## Remaining Risk

本轮验证现有主界面语言入口和 Logo 显示，不作其他语种全文翻译完成的结论。未生成或执行安装器，未覆盖本机已安装程序；此前 RC9 保留/回退的待选事项不由本次 Logo 变更自动决定。

![英文桌面 Logo](D:/AI-Education-Manager/acceptance/windows-host-language-logo-tests-20261207/evidence-final/en.png)
![中文桌面 Logo](D:/AI-Education-Manager/acceptance/windows-host-language-logo-tests-20261207/evidence-final/zh-CN.png)
![英文窄窗口 Logo](D:/AI-Education-Manager/acceptance/windows-host-language-logo-tests-20261207/evidence-final/en-narrow.png)
