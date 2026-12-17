@echo off
rem Purr Mew Cafe (Tuanjie) - BuildAndroid
setlocal
set "PROJECT=%~dp0.."
set "EDITOR=C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe"
if not exist "%EDITOR%" (
  for /d %%D in ("C:\Program Files\Tuanjie\Hub\Editor\*") do if exist "%%D\Editor\Tuanjie.exe" set "EDITOR=%%D\Editor\Tuanjie.exe"
)
if not exist "%PROJECT%\Logs" mkdir "%PROJECT%\Logs"
set "LOG=%PROJECT%\Logs\build-android.log"
echo Editor : %EDITOR%
echo Project: %PROJECT%
start "" /wait "%EDITOR%" -batchmode -nographics -quit -projectPath "%PROJECT%" -buildTarget Android -executeMethod BuildScripts.BuildAndroid -logFile "%LOG%"
echo ExitCode=%ERRORLEVEL%  log=%LOG%
exit /b %ERRORLEVEL%
