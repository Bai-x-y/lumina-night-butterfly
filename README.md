<div align="center">

# L U M I N A — 暗 夜 蝶 灵

**一款融合实时音乐可视化、三维秘境探索与微距生态互动的 3D 治愈系夜蝶飞行游戏**

[![Release](https://img.shields.io/github/v/release/Bai-x-y/lumina-night-butterfly?label=%E4%B8%8B%E8%BD%BD%E6%B8%B8%E6%88%8F%E5%8E%8B%E7%BC%A9%E5%8C%85&color=22d3ee&style=for-the-badge)](https://github.com/Bai-x-y/lumina-night-butterfly/releases/latest)
![Three.js](https://img.shields.io/badge/Three.js-0.187-0f172a?style=for-the-badge&logo=threedotjs)
![Web Audio API](https://img.shields.io/badge/Web%20Audio-32%E6%AE%B5%20FFT-1e3a5f?style=for-the-badge)
![Electron](https://img.shields.io/badge/Electron-Windows%20x64-0b253c?style=for-the-badge&logo=electron)

</div>

---

## 下载与游玩（Windows 桌面版）

> [!TIP]
> **开箱即玩**：已将打包好的游戏压缩包上传至本仓库 [**Releases**](https://github.com/Bai-x-y/lumina-night-butterfly/releases/latest)，无需配置任何开发环境。

1. 前往 [**Releases 最新版本页面**](https://github.com/Bai-x-y/lumina-night-butterfly/releases/latest)，下载游戏 `.zip` 压缩包（或安装程序）。
2. 将压缩包**完整解压**到本地文件夹后，直接双击 **`LUMINA.exe`** 即可进入游戏。
   - 若 Windows 弹出 SmartScreen 提示“已保护你的电脑”，点击 **「更多信息」 → 「仍要运行」** 即可。
3. **沉浸建议**：推荐佩戴耳机，进入游戏后按 **`F11`**（或 **`Alt + Enter`**）开启全屏；如轻薄本或核显需要更高帧率，可在 `Esc` 菜单切换画质为 **「流畅」**。

### 导入自己的音乐与歌词
- **方式一（文件夹批量放入）**：将你喜欢的 `.mp3` / `.flac` 音频以及同名 `.lrc` 歌词文件放入软件同级目录的 **`music/`** 文件夹中，重启或刷新本地曲库即可识别播放（内置自动读取内嵌专辑封面）。
- **方式二（游戏内快捷导入）**：按 **`L`** 打开 **「声文手账」**，可直接选择本地音频文件夹或单曲导入，亦支持与洛雪音乐（LX Music）联动同步播放与词轴微调。

---

## 四大奇幻秘境

支持在场景间自由飞行，穿过 **「秘境星渊星门」** 或按 **`B`** 键即可在四大暗夜秘境之间切换：

| 秘境 | 英文主题 | 景致与交互亮点 |
| :--- | :--- | :--- |
| **暗夜露叶林** | `MACRO NOCTURNE` | 雨夜巨叶微距世界、折光星露与苔岩林地，唤醒露叶触发卡林巴清音涟漪 |
| **幽光古深林** | `BIOLUMINESCENT WOODS` | 参天古木林海、实时倒影溪流与 3D 菌褶发光蘑菇，副歌触发极光与萤火光海 |
| **荧光深海** | `ABYSSAL LUMINESCENCE` | 丝带触须水母群、拟态鱼群、鹿角珊瑚与海沟峭壁，水母群随高潮同步脉动 |
| **星河水晶谷** | `STARLIT CRYSTAL LAKE` | 实时镜面星湖、浮空石英晶簇、古老星石拱门、风化柱廊与可演奏水晶竖琴 |

---

## 核心玩法与特色

- **开场序幕与展翼入场**：启动先呈现四幕水波星露开场 CG（按 `Space` / 点击可随时跳过），随后伴随 2.4 秒俯冲展翼运镜切入第三人称夜蝶视角（光明女神蝶 *Morpho helena* 羽翼建模与虹彩拖尾）。
- **流光星轨环 & 音律冲浪**：基于 32 段实时音频 FFT 与节拍检测，在空中生成通透极光星轨与星芒环；飞近音轨中心线可平滑吸附冲浪滑翔，串联星环触发递增和弦，零失败惩罚。
- **空中织弦（Sky Harp）**：开启织弦模式后，飞近露珠、音柱或景物即可在空中拉出弹性发光琴弦；玩家蝶、伴飞蝶群与回声蝶飞掠穿过时拨响五声音阶竖琴泛音。
- **回声之蝶（Echo Butterfly）**：按住 `E`（或通过环形轮盘）录制最长 `8 秒` 的 3D 飞行与音符轨迹，孵化出最多 3 只循环伴奏的星光回声蝶，实现多声部空中合奏。
- **花瓣环形轮盘 & 光之巢**：按住 **`Tab`**（或鼠标中键）在屏幕中央呼出 6 格玻璃态功能轮盘；消耗星光露珠在秘境中随心布置荧光音蘑、星晶风铃、水母光灯与合奏光莲。
- **微距摄影与歌词明信片**：按 **`X`** 随时采撷心动歌词并凝结金色记忆光珠；按 **`P`** 进入微距景深摄影模式，一键保存带歌词印记的电影感明信片 PNG。

---

## 操作速查

| 按键 | 功能说明 |
| :--- | :--- |
| **`W / A / S / D`** | 滑翔飞行（松手自动柔顺悬停） |
| **`Shift`** | 蝶翼冲刺加速 |
| **`Space`** | 释放共鸣脉冲（唤醒星露 / 脱离音律冲浪） |
| **`F`** / **`G`** | 凝结露珠或织弦光点 / 栖息落叶与观景台 |
| **`V`** | 切换第三人称微距跟随 / 第一人称视角 |
| **`Tab`** / **鼠标中键** | 呼出 6 格花瓣功能轮盘 |
| **`B`** / **`T`** / **`M`** | 切换秘境 / 天气氛围 / 背景乐章 |
| **`L`** / **`C`** / **`P`** | 声文手账（曲库/歌词） / 夜蝶图鉴 / 摄影模式 |
| **`X`** / **`Z`** / **`O`** | 摘录当前歌词 / 声呐指引 / 一键自动漫游观影 |
| **`Esc`** | 暂停菜单与画质调节（极致 / 均衡 / 流畅） |

---

## 本地开发与构建

如果你希望从源码自行修改、预览或重新打包桌面端：

```bash
# 1. 安装依赖
npm install

# 2. 打包前端资源（输出 dist/game.js）
npm run build

# 3. 运行静态安全与资产完整性审计
python scripts/audit.py

# 4. 启动 Electron 桌面端开发模式
npm run electron:dev

# 5. 重新打包 Windows 桌面端（输出至 release/）
npm run pack:win
```

### 目录结构

```text
lumina_game/
├── index.html                  # 主页面、UI 样式与入口
├── electron/main.cjs           # Electron 桌面壳与本地音乐服务桥接
├── src/
│   ├── main.js                 # 主渲染循环、飞行控制与系统调度
│   ├── introCg.js              # 启动前四幕开场 CG 序列
│   ├── world.js / realms.js    # 世界调度、四大秘境、三层远景与接触阴影
│   ├── butterflies.js          # 光明女神蝶建模、自然振翅物理与伴飞蝶群
│   ├── rhythmrings.js          # 流光星轨环与金色记忆光珠
│   ├── skyHarp.js              # 空中织弦物理与五声音阶合奏
│   ├── echoButterfly.js        # 回声之蝶 8 秒轨迹录制与循环伴奏
│   ├── echoes.js / audio.js    # 声文唱片、歌词对齐与 32 段 FFT 音频引擎
│   ├── procedural_assets.js    # 离线兼容（file://）轻量化程序化 3D 几何
│   └── assets_loader.js        # GLB 模型加载与 InstancedMesh 合批管线
├── assets/
│   ├── models/*.glb            # Blender 5.3 + Sculta 导出的高精 3D 资产
│   └── processed/*.jpg         # 预处理天空球与 PBR 材质贴图
└── scripts/
    ├── blender_build_assets.py # Blender 5.3 无头批量 PBR 建模脚本
    ├── sculta/*.sculta         # Sculta 硬表面遗迹建模脚本
    ├── audit.py                # 静态 DOM / Shader / 资产安全审计脚本
    └── make_share_pack.py      # 便携体验版（内置精选曲库）打包脚本
```
