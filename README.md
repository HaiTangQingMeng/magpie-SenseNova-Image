# SenseNova-Image MCP

一个 SenseNova 生图/改图 MCP，支持两种运行模式：

- `mode: 0`：通过本机 Magpie 网关调用 SenseNova
- `mode: 1`：不依赖 Magpie，直接用本机配置的 SenseNova API Key

默认关闭水印，不消耗 OpenAI 图片额度。

这个仓库的 Magpie Library 条目使用 `npx github:...`，不包含本机绝对
路径，因此可以跟随 Magpie Library 同步到其他电脑。

## 两种模式

配置文件默认位置：

```text
~/.config/sensenova-image-mcp/config.json
```

Windows 对应：

```text
%USERPROFILE%\.config\sensenova-image-mcp\config.json
```

示例：

```json
{
  "mode": 0,
  "apiKey": "",
  "baseUrl": "https://token.sensenova.cn",
  "model": "sensenova-u1.6-lite"
}
```

- `mode: 0`：默认模式，使用 Magpie 网关，`apiKey` 不需要填写。
- `mode: 1`：直连 SenseNova API，必须在本机配置 `apiKey`。
- `baseUrl` 默认 `https://token.sensenova.cn`，可按客户环境覆盖。
- `model` 默认 `sensenova-u1.6-lite`；工具参数里的 `model` 仍可覆盖。

首次创建配置：

```powershell
npx -y github:HaiTangQingMeng/magpie-SenseNova-Image --init-config
```

切换到本地 Key 模式并填写 Key：

```powershell
npx -y github:HaiTangQingMeng/magpie-SenseNova-Image --set-mode 1
```

然后编辑配置文件，把 `apiKey` 改成客户自己的 SenseNova Key。检查配置：

```powershell
npx -y github:HaiTangQingMeng/magpie-SenseNova-Image --show-config
```

`--show-config` 只会显示掩码后的 Key，不会输出完整密钥。

## 前置条件

每台电脑都需要 Node.js 20 或更高版本，并满足对应模式的条件：

- `mode: 0`：Magpie 正在运行，且 Magpie 中已登录或配置可用的
  SenseNova token-plan 账号
- `mode: 1`：客户自己的 SenseNova API Key 和对应模型权限
- 两种模式都需要网络访问 SenseNova

SenseNova 账号、登录状态、API Key 和额度都保存在每台电脑本地，不随
GitHub 仓库或 Magpie Library 同步。

## 在 Magpie 中添加

仓库地址：`https://github.com/HaiTangQingMeng/magpie-SenseNova-Image`

当前发布版本：`v1.1.0`。生产环境建议把命令固定为
`npx -y github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.0`，避免
`npx` 缓存或默认分支变化；升级时替换 tag。下面的示例为简洁起见使用
默认分支。

### 方式一：Magpie 界面

在 Magpie 的 **Library → MCP → 新的 MCP 服务器** 中填写：

| 字段 | 值 |
| --- | --- |
| 名称 | `SenseNova-Image` |
| 运行方式 | `命令` |
| 命令 | `npx -y github:HaiTangQingMeng/magpie-SenseNova-Image` |
| 启动超时 | `180` |
| Agent | 按需勾选，例如只勾 `Codex` |
| 同步到其他电脑 | **打开** |
| 经过 MCP 路由 | **打开** |
| 保持运行 | 默认关闭即可 |
| 高级 → 调用超时 | `300` 秒（如果界面提供） |

第一次启动时 `npx` 需要下载仓库和依赖，所以启动超时建议设为 180 秒
而不是 30/60 秒。

### 方式二：安装脚本

仓库拉下来后，在 PowerShell 中运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\install-magpie.ps1 `
  -Repo HaiTangQingMeng/magpie-SenseNova-Image `
  -Force
```

如果只想给 Codex 使用：

```powershell
powershell -ExecutionPolicy Bypass -File .\install-magpie.ps1 `
  -Repo HaiTangQingMeng/magpie-SenseNova-Image `
  -Agents codex `
  -Force
```

脚本会：

1. 检查 Node.js 和 Magpie；
2. 删除同名的旧 `SenseNova-Image` 条目（使用 `-Force` 时）；
3. 注册同步用的 `npx -y github:HaiTangQingMeng/magpie-SenseNova-Image`；
4. 不设置 `--local`，让条目可以跟随 Magpie Library 同步。

### 方式三：直接使用 Magpie CLI

```powershell
magpie library mcp add SenseNova-Image npx `
  agents=codex,claude,opencode,antigravity `
  timeout=180 call-timeout=300 `
  -- -y github:HaiTangQingMeng/magpie-SenseNova-Image
```

注意 `--` 的位置：Magpie 自己的 `agents=`、`timeout=` 等选项放在
`--` 前面，`-y github:...` 放在 `--` 后面作为 `npx` 的参数。

不要加 `--local`，否则这条 MCP 只会留在这台电脑，不会随 Library
同步。

## 与旧 `magpie-image` 共存

如果旧的 `magpie-image` 还绑定 Codex，会让 Codex 同时看到两套图片
工具。选择一种处理方式：

```powershell
# 只把旧 magpie-image 从 Codex 移除，保留给其他 Agent
magpie library mcp agents magpie-image antigravity,claude,opencode
```

或者只把新的 `SenseNova-Image` 绑定给 Codex：

```powershell
magpie library mcp agents SenseNova-Image codex
```

## 不使用 Magpie（mode 1）

客户没有安装 Magpie 时，不需要 Magpie Library；把同一个 `npx` 命令
直接配置到支持 stdio MCP 的客户端即可。例如 Codex：

```toml
[mcp_servers.sensenova_image]
command = "npx"
args = ["-y", "github:HaiTangQingMeng/magpie-SenseNova-Image"]
```

启动前确保本机配置文件已经是：

```json
{
  "mode": 1,
  "apiKey": "客户自己的 SenseNova API Key",
  "baseUrl": "https://token.sensenova.cn",
  "model": "sensenova-u1.6-lite"
}
```

这样 MCP 直接向 `https://token.sensenova.cn` 发请求，不访问
`127.0.0.1:3425`。如果客户的配置路径不同，可以设置
`SENSENOVA_IMAGE_CONFIG` 指向实际的 config 文件。

## 工具与参数

### `SenseNova-Image__generate_image`

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `prompt` | 必填 | 生成内容 |
| `model` | 模式 0：`sensenova-token-plan/sensenova-u1.6-lite`；模式 1：`sensenova-u1.6-lite` | 不写前缀时按模式自动处理 |
| `size` | `auto` | `auto`、`2K`、`4K` 或 `WIDTHxHEIGHT` |
| `n` | `1` | SenseNova 当前只支持 1 张 |
| `watermark` | `false` | 默认无水印 |
| `response_format` | `b64_json` | `b64_json` 或 `url` |
| `output_format` | `png` | `png`、`jpeg` 或 `webp` |
| `prompt_extend` | `true` | SenseNova 提示词增强 |
| `self_correction` | `true` | SenseNova 文本/质量自校正 |
| `path` | `~/Pictures/SenseNova-Image/...` | 输出文件或目录 |

### `SenseNova-Image__edit_image`

编辑或合并 1 到 5 张图片。`images` 支持本地绝对路径、HTTP(S) URL 或
data URL。其余参数与生图工具一致。

工具会返回保存后的绝对路径和图片内容。超过 16 MiB 的 base64 图片
只返回路径，不内联预览。

## 本地测试

```powershell
npm install
npm test
npm run test:direct
npm run test:magpie
npm run test:package
```

`npm test` 只列出 MCP 工具，不会生图；`test:direct` 用本地 mock API
验证 mode 1；`test:magpie` 用本地 mock 网关验证 mode 0，两者都不会
消耗真实额度。需要真实调用时，确保对应模式已配置好：

```powershell
node .\test-client.js "纯白背景中央一个红色圆形"
node .\test-client.js --edit "D:\path\to\input.png" "改成紫色"
```

## 可选：发布到 npm

如果以后发布到 npm，可以把 Magpie 命令换成更短的形式：

```text
npx -y sensenova-image-mcp
```

当前 GitHub 直装形式不需要先发布 npm。

## 同步原理

Magpie Library 同步的是 MCP 的配置条目，不是 `node_modules`。这里
的条目只有 `npx -y github:HaiTangQingMeng/magpie-SenseNova-Image`，所以其他电脑拿到
后可以自行通过 npm 下载代码和依赖。

配置文件 `~/.config/sensenova-image-mcp/config.json` 是每台电脑自己的，
不会随 Magpie Library 同步，也不应该提交到 Git。

Magpie 的 WebDAV、S3 或 GitHub 同步需要在 Magpie 中单独开启。

## 安全

- 不包含 Magpie provider key、SenseNova 登录信息或额度。
- `mode: 1` 的 API Key 只写在本机 config；不要提交、不要放进 Magpie
  Library 的 `env=`，否则会随同步或备份泄露。
- 不调用 OpenAI 图片接口。
- 默认只访问 `http://127.0.0.1:3425` 的本机 Magpie 网关。
- `mode: 1` 只访问配置里的 `baseUrl`，默认
  `https://token.sensenova.cn`。
- 远程网关可通过 `MAGPIE_GATEWAY_URL` 和 `MAGPIE_GATEWAY_KEY` 环境变量配置。
