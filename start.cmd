@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "FIRST_RUN="
docker compose version >nul 2>&1 || goto docker_error
docker info >nul 2>&1 || goto docker_error
if not exist ".env" if not defined APP_PASSWORD (
  powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $bytes=New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes); $secret=[BitConverter]::ToString($bytes).Replace('-',''); $f=[IO.File]::Open('.env',[IO.FileMode]::CreateNew); try { $data=[Text.Encoding]::ASCII.GetBytes('APP_USERNAME=receipt'+[Environment]::NewLine+'APP_PASSWORD='+$secret+[Environment]::NewLine); $f.Write($data,0,$data.Length) } finally { $f.Dispose() }"
  if errorlevel 1 goto failure
  set "FIRST_RUN=1"
)
docker compose up -d --build --wait || goto failure
for /f "delims=" %%a in ('docker compose port scanner 3000') do echo Receipt to Paperless is ready at http://%%a
echo Use the scanner username and password set in .env or your environment.
if defined FIRST_RUN type .env
popd
pause
exit /b 0
:docker_error
echo Start Docker Desktop with Linux containers and Compose, then try again.
:failure
popd
pause
exit /b 1
