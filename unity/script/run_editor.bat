@echo off
rem Purr Mew Cafe (Tuanjie) - open the project in the Tuanjie editor
setlocal
set "PROJECT=%~dp0.."
set "EDITOR=C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe"
if not exist "%EDITOR%" (
  for /d %%D in ("C:\Program Files\Tuanjie\Hub\Editor\*") do if exist "%%D\Editor\Tuanjie.exe" set "EDITOR=%%D\Editor\Tuanjie.exe"
)
echo Opening editor: %PROJECT%
start "" "%EDITOR%" -projectPath "%PROJECT%"
echo Remember to close the editor when done to save CPU.
