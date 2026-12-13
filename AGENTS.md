---
summary: LUMINA 3D asset pipeline rules (auto-switch Sculta vs Blender 5.3.0, InstancedMesh batching, offline fallback, and audit guards)
---

# LUMINA 3D 建模与场景管线项目规则

为兼顾画面质感与建模效率（节省额度并降低试错轮数），在 `lumina_game` 中制作或修改 3D 场景资产时，默认按资产类型**自动选择**以下工具链：

## 1. 建模工具自动分工（Sculta vs. Blender）

- **硬表面 / 建筑 / 遗迹 / 机关 / 几何器物 → 优先使用 Sculta (`sculta-3d`)**：
  - 适用范围：方尖碑、石灯柱、拱门、石碑、底座、亭台、几何浑天仪/星环、机械机关等硬表面零件。
  - 工作流：在 `scripts/sculta/<name>.sculta` 编写 Sculta-Pipe 脚本 → 运行 `npm run sculta:build`（内部执行 `--strict --critique` 水密校验），自动导出 `assets/models/<name>.glb` 与零 GPU 4 视角预览图到 `assets/models/sculta_previews/<name>.png`。
  - 交互试错需要时可直接调用本地 `npx sculta-mcp` / `node node_modules/sculta-3d/bin/sculta-mcp.mjs`。

- **自然有机形态或需程序化 PBR 贴图 / Draco 压缩 → 使用本机 Blender 5.3.0**：
  - 适用范围：古树、藤蔓、珊瑚、海葵、3D 菌褶蘑菇、花瓣、生物等自然造型，以及需要打包 Albedo/Roughness/Normal/Emission 贴图与 Draco 压缩的模型。
  - 可执行文件路径：`E:\Google\blender-5.3.0-windows-x64\blender-5.3.0-windows-x64\blender.exe`（位于工作区外，调用 `run_command` 需 `BypassSandbox: true`）。
  - 工作流：更新 `scripts/blender_build_assets.py` 并无头运行，导出到 `assets/models/<name>.glb` 与 `assets/models/blend/<name>.blend`。

## 2. 统一接入与离线兼容规范

1. **混合加载与合批**：所有 `.glb` 在 [src/assets_loader.js](src/assets_loader.js) 的 `MODEL_MANIFEST` 注册；场景中挂槽位时优先传入 `batchRoot: group` 以启用 `THREE.InstancedMesh` 合批（每帧跟随父级摆动或浮空的物体额外传 `dynamic: true`）。
2. **离线兜底**：必须在 [src/procedural_assets.js](src/procedural_assets.js) 中提供匹配的轻量程序化几何兜底，保证直接双击 `index.html`（`file://`）零报错运行。
3. **修改后必检**：修改 `src/` 或 `index.html` 后，运行 `npm run build` 与 `python scripts/audit.py`（必须输出 `ALL CHECKS PASSED`；禁止在 `src/*.js` 中出现 `TextureLoader` 字样；所有 GLSL `pow(x, y)` 必须包裹 `max(0.0001, ...)`）。
