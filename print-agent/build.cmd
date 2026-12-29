@echo off
rem Builds bin\PrintAgent.exe with the compiler that comes with Windows. Nothing has to be installed.
rem "build.cmd test" also builds and runs the self-test, which prints only into files.
rem "build.cmd publish" does both and then puts the build where the web app offers it for download. Commit that file.
setlocal
cd /d "%~dp0"
set "FW=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319"
set "WINMD=%WINDIR%\System32\WinMetadata"
for /d %%D in ("%WINDIR%\Microsoft.NET\assembly\GAC_MSIL\System.Runtime\*") do set "FACADE=%%D\System.Runtime.dll"
set REFS=/r:"%FACADE%" /r:"%FW%\System.Runtime.WindowsRuntime.dll" /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Security.dll ^
 /r:"%WINMD%\Windows.Foundation.winmd" /r:"%WINMD%\Windows.Data.winmd" /r:"%WINMD%\Windows.Graphics.winmd" /r:"%WINMD%\Windows.Storage.winmd"
if not exist bin mkdir bin

"%FW%\csc.exe" /nologo /codepage:65001 /optimize+ /warnaserror+ /target:winexe /out:bin\PrintAgent.exe %REFS% src\*.cs
if errorlevel 1 exit /b 1
echo Built: %~dp0bin\PrintAgent.exe

set "TESTING="
if /i "%~1"=="test" set "TESTING=1"
if /i "%~1"=="publish" set "TESTING=1"
if not defined TESTING exit /b 0
"%FW%\csc.exe" /nologo /codepage:65001 /warnaserror+ /target:exe /out:bin\SelfTest.exe %REFS% src\WinRt.cs src\PrintEngine.cs tests\SelfTest.cs
if errorlevel 1 exit /b 1
bin\SelfTest.exe bin\selftest
if errorlevel 1 exit /b 1
if /i not "%~1"=="publish" exit /b 0
set "OFFER=..\softech_printing_erp\public\downloads"
if not exist "%OFFER%" mkdir "%OFFER%"
copy /y bin\PrintAgent.exe "%OFFER%\PrintAgent.exe" >nul
if errorlevel 1 exit /b 1
echo Published for download from the web app.
