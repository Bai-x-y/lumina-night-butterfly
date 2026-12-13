@echo off
chcp 65001 >nul
where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [提示] 未检测到 Node.js，请先安装 Node.js 后再运行本联动启动器。
  pause
  exit /b 1
)
echo 正在启动 LUMINA 3D × 全网搜歌 (musicdl) ^& 洛雪音乐本地联动服务...
echo 启动后将自动在默认浏览器打开游戏，游玩期间请勿关闭此窗口。
echo.
node "%~dp0scripts\lx_bridge.mjs" --open
pause
