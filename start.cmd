@echo off
setlocal
pushd "%~dp0" || exit /b 1
docker compose version >nul 2>&1 || goto docker_error
docker info >nul 2>&1 || goto docker_error
for /f "delims=" %%i in ('docker compose config --images') do set "SCANNER_IMAGE=%%i"
if not defined SCANNER_IMAGE goto failure
docker image inspect "%SCANNER_IMAGE%" >nul 2>&1 && goto start
docker compose pull scanner && goto start
echo Trying the prebuilt GitHub release download...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $arch=docker version --format '{{.Server.Arch}}'; if($arch -notin 'amd64','arm64'){exit 1}; $url='https://github.com/deac05/receipt-to-paperless/releases/download/v'+$env:SCANNER_IMAGE.Split(':')[-1];$name='receipt-to-paperless-'+$arch+'.tar.gz';$f=[IO.Path]::GetTempFileName();try{$sums=Invoke-RestMethod ($url+'/SHA256SUMS');Invoke-WebRequest -UseBasicParsing ($url+'/'+$name) -OutFile $f; $hash=(Get-FileHash $f -Algorithm SHA256).Hash; if(($sums -split [char]10) -notcontains ($hash+'  '+$name)){throw 'Checksum mismatch'};docker load -i $f;exit $LASTEXITCODE}finally{Remove-Item -LiteralPath $f}"
if errorlevel 1 docker build -t "%SCANNER_IMAGE%" . || goto failure
:start
docker compose up -d --wait || goto failure
for /f "delims=" %%a in ('docker compose port scanner 3000') do echo Open http://%%a on the Docker host.
docker compose logs --no-log-prefix --tail 12 scanner | findstr /c:"One-time scanner setup code:"
echo Already set up? Use your existing scanner login. See docs\setup.md for phone access.
popd
pause
exit /b 0
:docker_error
echo Start Docker Desktop with Linux containers and Compose, then try again.
:failure
popd
pause
exit /b 1
