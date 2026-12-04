# SenseNova-Image MCP

让 Agent 通过 Magpie 或 SenseNova API 生成、编辑图片。

## 功能

- 文生图：根据提示词生成图片
- 图片编辑：图生图、风格修改、画面替换、多图参考
- 每次可传 1–5 张图片，第一张为主编辑图
- 默认不加水印
- 默认关闭提示词增强，保持原始提示词
- 支持 `png`、`jpeg`、`webp` 输出
- 支持两种认证模式：
  - `mode: 0`：使用本机 Magpie 网关
  - `mode: 1`：使用本机配置的 SenseNova API Key
- 不消耗 OpenAI 图片额度

## 前置条件

- Node.js 20 或更高版本
- 模式 0：Magpie 正在运行，并已登录可用的 SenseNova 账号
- 模式 1：客户自己的 SenseNova API Key

## 安装

### 有 Magpie

在 Magpie 的 **Library → MCP → 新的 MCP 服务器** 中填写：

| 字段 | 值 |
| --- | --- |
| 名称 | `SenseNova-Image` |
| 运行方式 | `命令` |
| 命令 | `npx -y github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.1` |
| 启动超时 | `180` |
| Agent | 按需勾选 |
| 同步到其他电脑 | 打开 |
| 经过 MCP 路由 | 打开 |
| 高级 → 调用超时 | `300` 秒 |

也可以使用安装脚本：

```powershell
powershell -ExecutionPolicy Bypass -File .\install-magpie.ps1 -Force
```

### 没有 Magpie

直接把下面命令配置到支持 stdio MCP 的客户端即可。

Codex `~/.codex/config.toml`：

```toml
[mcp_servers.sensenova_image]
command = "npx"
args = ["-y", "github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.1"]
```

Claude Desktop 或其他 JSON 配置：

```json
{
  "mcpServers": {
    "sensenova-image": {
      "command": "npx",
      "args": [
        "-y",
        "github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.1"
      ]
    }
  }
}
```

## 配置

配置文件路径：

```text
~/.config/sensenova-image-mcp/config.json
```

Windows：

```text
%USERPROFILE%\.config\sensenova-image-mcp\config.json
```

路径会自动使用当前用户目录，不会写死到某个用户名。

初始化配置：

```powershell
npx -y github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.1 --init-config
```

切换到本地 Key 模式：

```powershell
npx -y github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.1 --set-mode 1
```

然后编辑配置文件：

```json
{
  "mode": 1,
  "apiKey": "你的 SenseNova API Key",
  "baseUrl": "https://token.sensenova.cn",
  "model": "sensenova-u1.6-lite"
}
```

查看当前配置（Key 会显示为掩码）：

```powershell
npx -y github:HaiTangQingMeng/magpie-SenseNova-Image#v1.1.1 --show-config
```

模式说明：

| mode | 请求去向 | 需要什么 |
| --- | --- | --- |
| `0` | 本机 Magpie 网关 | Magpie + SenseNova 登录 |
| `1` | `https://token.sensenova.cn` | 本机 config 中的 API Key |

## 使用

安装后会出现两个工具：

- `SenseNova-Image__generate_image`
- `SenseNova-Image__edit_image`

### 生成图片

```json
{
  "prompt": "一个在台灯下埋头工作的少女，暖色侧光，电影感",
  "size": "2K",
  "path": "D:\\images\\girl.png"
}
```

### 编辑图片

```json
{
  "images": ["D:\\images\\girl.png"],
  "prompt": "保持人物和构图不变，把背景改成夜晚书房",
  "size": "auto",
  "path": "D:\\images\\girl-night.png"
}
```

多图参考：

```json
{
  "images": [
    "D:\\images\\main.png",
    "D:\\images\\reference.png"
  ],
  "prompt": "以第一张为主图，参考第二张的画风和配色"
}
```

## 参数

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `prompt` | 必填 | 生成或编辑指令 |
| `images` | 编辑时必填 | 1–5 张本地路径、URL 或 data URL |
| `model` | 按模式决定 | 工具参数可以覆盖 config |
| `size` | `auto` | `auto`、`2K`、`4K` 或 `WIDTHxHEIGHT` |
| `n` | `1` | SenseNova 当前只支持 1 张 |
| `watermark` | `false` | 是否添加 SenseNova 水印 |
| `response_format` | `b64_json` | `b64_json` 或 `url` |
| `output_format` | `png` | `png`、`jpeg`、`webp` |
| `prompt_extend` | `false` | 默认关闭提示词增强；设为 `true` 才自动增强 |
| `self_correction` | `true` | 文本/质量自校正 |
| `path` | `~/Pictures/SenseNova-Image/...` | 输出文件或目录 |

## 注意

- API Key 只保存在本机 config，不会随 Magpie Library 同步。
- 不要把 API Key 提交到 Git，也不要发到聊天里。
- 图片默认保存到当前用户的 `~/Pictures/SenseNova-Image`。
- 编辑多图时，第一张是主图，其余作为参考。
- 大图建议先压缩到 4 MB 以内再上传。
- 客户机器上的配置路径会自动使用客户自己的用户目录。
