# LUX-Switch

LUX-Switch 是面向 [LUX-Code](https://www.claudeip.online/) 用户的 Windows 桌面配置工具。登录后，选择已有 API 密钥或按分组创建一把新密钥，即可将服务地址、密钥和默认模型导入本机客户端。

[下载 Windows x64 版](https://github.com/Xulijun180/lux-switch/releases/download/v0.5.2/LUX-Switch-0.5.2-windows-x64.exe) · [全部版本](https://github.com/Xulijun180/lux-switch/releases) · [图文教程](https://docs.claudeip.online/setup/lux-switch) · [MIT 许可](LICENSE)

## 快速开始

1. 先安装需要配置的 Codex、Claude Code 或 OpenCode。LUX-Switch 需要 Windows x64、.NET Framework 4.8 和 Microsoft Edge WebView2 Runtime。
2. 从 [Releases](https://github.com/Xulijun180/lux-switch/releases/latest) 下载以 `.exe` 结尾的程序，双击运行，无需安装。当前测试版未签名，可用同一版本的 `SHA256SUMS.txt` 核对文件。
3. 点击「使用 LUX-Code 登录」，在工作台选择要配置的工具。选好 Key 和模型后，点击「一键导入」或「创建并导入」，再重启目标工具。

> 导入会在个人配置中明文保存密钥。请只在可信的个人设备上操作，提交问题时不要附上密钥、登录凭据或完整配置文件。

本仓库包含 Windows 客户端、配置引擎及测试。账户、分组和用量功能连接 LUX-Code 在线服务，使用真实账户调用模型可能产生费用。

## 登录和使用

- 点击「使用 LUX-Code 登录」，在系统默认浏览器确认账户并点「允许并登录」。如果浏览器已经登录面板，无需再输入密码。尚未登录时，可用面板提供的邮箱、Linux.do 等方式登录。也可以在应用中选择「使用邮箱和密码」，按提示输入动态验证码。没有账户也能浏览公开模型。
- 工作台展示账户余额、今日实际费用、请求次数与密钥数量。可查看分组、模型、近七天用量、每天的模型明细、渠道状态和订单，点击「刷新」重新读取。统计日期按北京时间计算。
- 账户设置、限额修改、充值、兑换和逐笔记录在系统浏览器中打开，可能需要单独登录。教程使用 https://docs.claudeip.online/ 。
- Windows 版默认勾选「保持登录」。刷新凭证用 Windows DPAPI 加密保存，最长 30 天。共用电脑请取消勾选。退出应用账户会撤销本台设备的授权，保留浏览器登录。也可以在 https://www.claudeip.online/lux/devices 撤销授权。浏览器预览、直接邮箱登录仅在内存中保留会话。
- 「体验演示版」使用独立的模拟数据，展示安装配置、项目启动和修复。真实账户页不会自动安装工具、修改本地配置、创建密钥、支付或调用计费模型。桌面运行数据位于 %LOCALAPPDATA%\LUX-Switch\Desktop。

## 配置本机 Agent

1. 在工作台点击「我的 API 密钥」，查看已有 Key 的名称、尾号、分组和状态。配置工具时可按名称、尾号或分组搜索密钥，切换到「不可用」可查看原因。旧版只读会话需先退出并重新登录一次。此后使用 Key 无需额外打开浏览器。
2. 在可用 Key 旁选择 Claude Code、Codex 或 OpenCode。也可以从「新建 Key」选择工具，再选分组、名称及默认模型。没有列出模型时，可以输入分组支持的模型 ID。
3. 点「一键导入」或「创建并导入」。也可仅创建 Key，以后再导入。创建后若本地写入失败，直接重试导入即可。浏览器预览只支持查看和创建。
4. 完全退出并重新启动目标 Agent。OpenCode 可在模型列表选择 LUX-Code。默认沿用已有的 V1 或 V2 配置格式，新安装默认 V2。如仍在用 V1，可在导入时显式选择。

导入会将选中的 Key 以明文写入提示的个人配置文件，切换当前模型与服务商。请勿共享配置。退出 LUX-Switch 或撤销登录不会禁用已写入的 Key。要停用密钥，请前往 https://www.claudeip.online/keys 。

### 命令行与桌面端

- Codex CLI 和 Codex 桌面端共用同一份个人配置，导入一次即可。使用自定义 CODEX_HOME 时，两端需指向相同目录。
- Claude Code 默认勾选「同时配置 Claude Desktop」。选一次密钥和兼容的 Claude 模型即可写入两端，不会再创建第二把 Key。Desktop 会切到第三方网关模式并选中独立的 LUX-Switch 配置。完全退出两端后再打开。
- 如只使用命令行，或所选分组只支持 Claude Code，请取消勾选。Claude Desktop 支持 Claude 系列模型直连，暂不做其他模型的本地代理映射。
- 同步是一次性写入。后续更换 Key 时请再次导入，原来保存在两端的明文配置不会随面板修改自动更新。

每个工具保留最近一次导入前的加密备份。Claude 双端同步时一起备份和恢复。在相同工具的配置窗口点击「恢复上次配置」。若文件后来被其他程序修改，软件会停止恢复以保护新内容。不会改动 Codex 的 auth.json。安装 Agent 和实际调用模型需另行操作。

## 开发和测试

使用 Node.js 24、PowerShell 7、Rust stable x64 MSVC 和 Visual Studio C++ 构建工具。在项目根目录执行

```powershell
npm.cmd ci
npm.cmd run dev
```

测试和发布

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:ui
npm.cmd run test:account
npm.cmd run test:agents
cargo test --locked --manifest-path agent-core/Cargo.toml
pwsh -NoProfile -File .\desktop\build.ps1 -SmokeTest
```

构建完成后，运行 `release/LUX-Switch.exe`。

界面测试使用本机 Microsoft Edge，在临时预览端口执行，截图放入 release。桌面构建脚本通过校验和验证 WebView2 SDK，使用 Windows .NET Framework 编译器生成单文件 EXE。隐藏启动检查使用独立测试数据。账户测试使用拦截的模拟响应。可给 EXE 添加 --panel-test 参数在隐藏窗口中验证独立 Windows 加密存储、模拟拒绝回调和真实公开模型广场，退出码 0 表示成功。

## 代码结构

- src/oidc.ts 实现授权码和 PKCE，使用 jose 校验账户身份。桌面端仅在授权期间监听随机本机回环端口，最长 5 分钟。
- src/account.tsx 和 src/panel.ts 处理真实账户界面和 HTTPS 业务请求。vite.config.mjs 仅为回环地址预览提供相同的受限接口。
- src/demo.ts 管理状态转换与存储。src/main.tsx 和 src/ui.tsx 提供界面与演示流程。
- desktop/ 包含 WinForms 和 WebView2 容器、打包脚本与原生图标。React 静态资源嵌入 EXE。PanelClient.cs 仅将指定账户请求发往 https://www.claudeip.online/api/v1/ 。没有系统命令桥接。
- tests/ 覆盖状态和端到端交互。public/ 存放品牌及插画。

## 许可与致谢

LUX-Switch 原创代码采用 [MIT 许可证](LICENSE)。第三方代码及资源保留各自的许可证。

配置引擎复用了 [CC Switch v4.0.47](https://github.com/farion1231/cc-switch)（© 2025 Jason Young）的 JSONC 文档编辑器、Claude 连接字段规则、Desktop 模型名称校验与网关字段规则、Codex TOML 更新函数，OpenCode 导入按其 V1/V2 规则适配。详见 [CC Switch 许可证](agent-core/CC-Switch-LICENSE.txt)、[Rust 依赖声明](agent-core/THIRD-PARTY.txt) 和 [LobeHub Icons 许可证](desktop/LobeIcons-LICENSE.txt)。桌面包包含前端和 WebView2 的许可证声明。
