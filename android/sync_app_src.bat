@echo off
rem Sync desktop sources (../desktop) into Android assets before building.
setlocal
set SRC=%~dp0..\desktop
set DST=%~dp0app\src\main\assets\python_src

if not exist "%SRC%\app.py" (
  echo [ERROR] app.py not found in %SRC%
  exit /b 1
)

copy /y "%SRC%\app.py" "%DST%\app.py" >nul
if errorlevel 1 ( echo [ERROR] copy app.py failed & exit /b 1 )

for %%f in (app.js index.html style.css reader.css endfield.css start.html qrcode.js favicon.ico panel.html panel.js panel.css) do (
  if exist "%SRC%\web\%%f" copy /y "%SRC%\web\%%f" "%DST%\web\%%f" >nul
)

rem 图标贴图 / 字体等子目录(递归同步)
if exist "%SRC%\web\icons" xcopy /e /i /y "%SRC%\web\icons" "%DST%\web\icons" >nul
if exist "%SRC%\web\fonts" xcopy /e /i /y "%SRC%\web\fonts" "%DST%\web\fonts" >nul

echo Synced: app.py + web/* (+ web/icons, web/fonts) into app/src/main/assets/python_src
endlocal
