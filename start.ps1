# Starts the Django API and the Vite dev server in two new PowerShell windows.
$root = $PSScriptRoot

Start-Process powershell -ArgumentList '-NoExit', '-Command', "Set-Location '$root\backend'; .\.venv\Scripts\python.exe manage.py runserver 8000"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "Set-Location '$root\frontend'; npm run dev"

Write-Host 'Backend:  http://127.0.0.1:8000/api/songs/'
Write-Host 'Operator: http://localhost:5173'
Write-Host 'NPresenter - Northpraise Called to Worship (c) NPmedia'
