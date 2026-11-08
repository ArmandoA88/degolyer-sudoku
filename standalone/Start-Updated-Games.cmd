@echo off
cd /d "%~dp0"
"%~dp0DeGolyer-Sudoku-Server-Update.exe" --port 8788 --data-dir "%~dp0SudokuData" %*
pause
