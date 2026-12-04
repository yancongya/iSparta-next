@echo off
rem Full L1 guard suite (pure Node, ~20s). Output stays on screen.
rem   run-test.cmd            all guards
rem   run-test.cmd onboarding only specs whose filename contains "onboarding"
setlocal
set PATH=C:\nvm4w\nodejs;C:\Users\Administrator\.local\bin;C:\WINDOWS\system32;C:\WINDOWS
cd /d "%~dp0..\.."
call node scripts\dev\test.js %*
