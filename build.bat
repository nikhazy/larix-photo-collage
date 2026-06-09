@echo off
REM Build a single-file Windows .exe with PyInstaller.
REM Run once first:    pip install -r requirements.txt
REM Then:              build.bat
REM Output:            dist\number-mask-editor.exe

setlocal
where pyinstaller >nul 2>&1
if errorlevel 1 (
  echo Installing PyInstaller...
  pip install pyinstaller || goto :error
)

if exist build  rmdir /s /q build
if exist dist   rmdir /s /q dist

pyinstaller --clean --noconfirm build.spec || goto :error

echo.
echo === Build complete ===
echo Exe: %CD%\dist\number-mask-editor.exe
exit /b 0

:error
echo Build failed.
exit /b 1
