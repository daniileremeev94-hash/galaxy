@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%~1"=="" (set "msg=Обновление игры") else (set "msg=%~1")
echo [1/3] git add -A
git add -A
echo [2/3] git commit -m "%msg%"
git commit -m "%msg%"
if errorlevel 1 echo (нечего коммитить или ошибка коммита)
echo [3/3] git push origin main
git push origin main
echo.
echo Готово.
pause
