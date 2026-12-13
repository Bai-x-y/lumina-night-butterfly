# LUMINA Blender 精细模型替换目录 (`assets/models/`)

`lumina_game` 采用 **Blender `.glb` 混合热替换 + 高精度有机程序化模型兜底** 管线（见 `src/assets_loader.js`）。

## 1. 支持的模型槽位与文件名

只要将以下任意 `.glb` 文件放入本目录，并通过本地服务（如双击根目录 `启动游戏_联动洛雪音乐.bat`）运行游戏，场景会自动加载并替换对应模型；在纯静态 `file://` 双击打开 `index.html` 或某模型尚未提供时，自动使用内置高精度程序化几何体，零报错。

| 文件名 | 对应秘境 | 替换对象 | 建议三角面数 | 原点与朝向 |
| :--- | :--- | :--- | :--- | :--- |
| `ancient_tree.glb` | 幽光古深林 | 14 棵巨型古树与树冠 | 3,000–8,000 | 树根底部中心 `(0,0,0)`，+Y 向上 |
| `branch_coral.glb` | 荧光深海 | 珊瑚平台边缘及外环分支珊瑚 | 1,500–4,000 | 珊瑚根部中心 `(0,0,0)`，+Y 向上 |
| `sea_anemone.glb` | 荧光深海 | 珊瑚台周围摇曳发光海葵 | 800–2,000 | 底座中心 `(0,0,0)`，+Y 向上 |
| `crystal_cluster.glb` | 星河水晶谷 | 浮岛边缘及外环多棱晶簇 | 400–1,200 | 晶簇底部中心 `(0,0,0)`，+Y 向上 |
| `ancient_arch.glb` | 星河水晶谷 | 6 座星石共振拱门 | 1,500–4,000 | 拱门底部中心 `(0,0,0)`，跨度沿 X 轴，+Y 向上 |
| `star_lotus.glb` | 星河水晶谷 | 18 朵镜面星湖睡莲花冠 | 800–2,000 | 花托底部中心 `(0,0,0)`，+Y 向上 |
| `glow_mushroom.glb` | 幽光古深林 | 26 朵 3D 菌褶发光蘑菇（`InstancedMesh` 合批） | 1,200–3,000 | 菌柄底部中心 `(0,0,0)`，+Y 向上 |
| `star_obelisk.glb` | 星河水晶谷 | 6 座古代星纹方尖碑（Sculta 构建 + `InstancedMesh` 合批） | 600–2,000 | 底座中心 `(0,0,0)`，+Y 向上 |
| `star_lantern_pillar.glb` | 星河水晶谷 | 6 座星火镂空石灯柱（Sculta 布尔镂空 + `InstancedMesh` 合批） | 600–2,000 | 底座中心 `(0,0,0)`，+Y 向上 |

> 加载器会自动读取包围盒并归一化中心与尺度，内置 **Draco 解压（`assets/draco/`）** 与 **`THREE.InstancedMesh` 按秘境合批渲染**（支持静态与动态摆动/浮空同步），并在未开启 HTTP 服务时无缝降级回高精度程序化几何体。

## 2. 一键用 Blender 或 Sculta 生成/重建 `.glb`

### A. 使用 Sculta（`sculta-3d` WASM，超轻量硬表面建筑与预览）

```powershell
npm run sculta:build
```

会自动编译 `scripts/sculta/*.sculta` 并导出水密验证后的 `.glb` 与 4 视角零 GPU 预览图到 `assets/models/sculta_previews/`；也可通过 `npx sculta-mcp` 启动内置 MCP 服务交互式建模。

### B. 使用 Blender（有机制雕 + 程序化 PBR 贴图 + Draco 压缩）

安装 Blender（3.6+ / 4.x / 5.x）后，在项目根目录运行：

```powershell
blender --background --python scripts/blender_build_assets.py
```

脚本会在本目录生成 7 个带打包程序化 PBR 贴图（Albedo / Roughness / Normal / Emission）与 Draco 压缩的 `.glb` 文件，并在 `assets/models/blend/` 生成对应的 `.blend` 源文件，方便你直接在 Blender 里继续精细雕刻、烘焙贴图并重新导出覆盖 `.glb`。
