@echo off
setlocal

pushd "%~dp0..\agents"
set "ABS_SRC_ROOT=%CD%"
popd

set "ABS_CMD_ROOT=%ABS_SRC_ROOT%\commands"

echo.
echo Select link target:
echo   1. OpenCode       (~/.config/opencode)
echo   2. Copilot CLI    (~/.copilot)
echo   3. Claude Code    (~/.claude)
echo   4. Codex          (~/.codex)
echo   5. All
echo   6. Clean dead links only
echo.
set /p choice="Enter choice (1/2/3/4/5/6): "

if "%choice%"=="1" goto opencode
if "%choice%"=="2" goto copilot
if "%choice%"=="3" goto claude
if "%choice%"=="4" goto codex
if "%choice%"=="5" goto all
if "%choice%"=="6" goto cleanonly
echo Invalid choice.
pause
exit /b 1

:opencode
set "DST_ROOT=%USERPROFILE%\.config\opencode"
call :do_link_opencode
call :prompt_clean
echo Done.
pause
exit /b

:copilot
set "DST_ROOT=%USERPROFILE%\.copilot"
call :do_link_copilot
call :prompt_clean
echo Done.
pause
exit /b

:claude
set "DST_ROOT=%USERPROFILE%\.claude"
call :do_link_claude
call :prompt_clean
echo Done.
pause
exit /b

:codex
set "DST_ROOT=%USERPROFILE%\.codex"
call :do_link_codex
call :prompt_clean
echo Done.
pause
exit /b

:all
set "DST_ROOT=%USERPROFILE%\.config\opencode"
call :do_link_opencode
set "DST_ROOT=%USERPROFILE%\.copilot"
call :do_link_copilot
set "DST_ROOT=%USERPROFILE%\.claude"
call :do_link_claude
set "DST_ROOT=%USERPROFILE%\.codex"
call :do_link_codex
call :prompt_clean
echo Done.
pause
exit /b

:cleanonly
call :run_clean_apply
echo Done.
pause
exit /b

REM Ask to remove dead links after linking. link.bat only creates links,
REM so disabled or renamed skills leave links pointing at missing sources.
:prompt_clean
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0clean-dead-links.ps1"
REM exit code 2 means dead links found; anything else skips the prompt
if not errorlevel 2 exit /b
if errorlevel 3 exit /b
set "cleanans="
set /p cleanans="Remove dead links listed above? (y/N): "
if /I "%cleanans%"=="y" call :run_clean_apply
exit /b

:run_clean_apply
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0clean-dead-links.ps1" -Apply
exit /b

:do_link_opencode
if not exist "%DST_ROOT%" mkdir "%DST_ROOT%"
set "SRC=%ABS_SRC_ROOT%\agents"
set "DST=%DST_ROOT%\agents"
call :link_dir
REM Do not use agents\commands as target: agents is itself a link,
REM so that path resolves back inside the repository.
set "SRC=%ABS_CMD_ROOT%"
set "DST=%DST_ROOT%\commands"
call :link_dir
REM instructions not linked: opencode.json points at ~/.agents/instructions/AGENTS.md
REM skills not linked here: opencode reads ~/.agents/skills directly
call :do_link_agents_skills
exit /b

:do_link_copilot
if not exist "%DST_ROOT%" mkdir "%DST_ROOT%"
set "SRC=%ABS_SRC_ROOT%\agents"
set "DST=%DST_ROOT%\agents"
call :link_dir
set "SRC=%ABS_SRC_ROOT%\instructions"
set "DST=%DST_ROOT%\instructions"
call :link_dir
set "SRC=%ABS_SRC_ROOT%\commits"
set "DST=%DST_ROOT%\commits"
call :link_dir
for /D %%S in ("%ABS_SRC_ROOT%\skills\*") do (
    set "SRC=%%S"
    set "DST=%DST_ROOT%\skills\%%~nxS"
    call :link_dir
)
exit /b

:do_link_claude
if not exist "%DST_ROOT%" mkdir "%DST_ROOT%"
set "SRC=%ABS_SRC_ROOT%\instructions\AGENTS.md"
set "DST=%DST_ROOT%\CLAUDE.md"
call :link_file
set "SRC=%ABS_SRC_ROOT%\agents"
set "DST=%DST_ROOT%\agents"
call :link_dir
set "SRC=%ABS_CMD_ROOT%"
set "DST=%DST_ROOT%\commands"
call :link_dir
for /D %%S in ("%ABS_SRC_ROOT%\skills\*") do (
    if /I not "%%~nxS"==".shared" (
        set "SRC=%%S"
        set "DST=%DST_ROOT%\skills\%%~nxS"
        call :link_dir
    )
)
exit /b

:do_link_agents_skills
set "AGENTS_ROOT=%USERPROFILE%\.agents"
if not exist "%AGENTS_ROOT%" mkdir "%AGENTS_ROOT%"
for /D %%S in ("%ABS_SRC_ROOT%\skills\*") do (
    if /I not "%%~nxS"==".shared" (
        set "SRC=%%S"
        set "DST=%AGENTS_ROOT%\skills\%%~nxS"
        call :link_dir
    )
)
exit /b

:do_link_codex
if not exist "%DST_ROOT%" mkdir "%DST_ROOT%"
for /D %%S in ("%ABS_SRC_ROOT%\skills\*") do (
    if /I not "%%~nxS"==".shared" (
        set "SRC=%%S"
        set "DST=%DST_ROOT%\skills\%%~nxS"
        call :link_dir
    )
)
echo [NOTE] Codex global instructions: edit %DST_ROOT%\AGENTS.md manually
exit /b

:link_dir
if exist "%DST%" (
    echo [SKIP] %DST%
    exit /b
)
for %%A in ("%DST%") do set "PARENT=%%~dpA"
if not exist "%PARENT%" mkdir "%PARENT%"
mklink /D "%DST%" "%SRC%"
if errorlevel 1 (
    echo [FAIL] %DST% -^> %SRC%
) else (
    echo [OK]   %DST% -^> %SRC%
)
exit /b

:link_file
if exist "%DST%" (
    echo [SKIP] %DST%
    exit /b
)
for %%A in ("%DST%") do set "PARENT=%%~dpA"
if not exist "%PARENT%" mkdir "%PARENT%"
mklink "%DST%" "%SRC%"
if errorlevel 1 (
    echo [FAIL] %DST% -^> %SRC%
) else (
    echo [OK]   %DST% -^> %SRC%
)
exit /b
