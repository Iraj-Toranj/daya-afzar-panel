@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>&1
if errorlevel 1 (
  echo Python was not found. Install Python and tick "Add python.exe to PATH".
  pause
  exit /b 1
)
set "PYTHONPATH=%~dp0libs"
python -c "import flask, openpyxl" >nul 2>&1
if not errorlevel 1 goto run

echo Bundled libraries could not be loaded. Installing from the internet...
set "PYTHONPATH="
if not exist venv\Scripts\python.exe python -m venv venv
call venv\Scripts\activate
python -m pip install -q -r requirements.txt
if errorlevel 1 (
  echo.
  echo Install failed. Check the internet connection and send the error above.
  pause
  exit /b 1
)

:run
python app.py
pause
