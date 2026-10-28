@echo off
setlocal
cd /d E:\pangaeapathways
echo === LOGIN (auto clock in) ===
curl -s -c cookies.txt -b cookies.txt -X POST http://localhost:8000/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"ceo@pangaeapathways.com\",\"password\":\"Admin@123\"}"
echo.
echo.
echo === attendance/me after login ===
curl -s -c cookies.txt -b cookies.txt http://localhost:8000/api/hr/attendance/me
echo.
echo.
echo === LOGOUT (auto clock out) ===
curl -s -c cookies.txt -b cookies.txt -X POST http://localhost:8000/api/auth/logout -H "Content-Type: application/json" -d "{}"
echo.
echo.
echo === RE-LOGIN ===
curl -s -c cookies.txt -b cookies.txt -X POST http://localhost:8000/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"ceo@pangaeapathways.com\",\"password\":\"Admin@123\"}"
echo.
echo.
echo === attendance/me verify clock out persisted ===
curl -s -c cookies.txt -b cookies.txt http://localhost:8000/api/hr/attendance/me
echo.
echo.
echo === FINAL LOGOUT ===
curl -s -c cookies.txt -b cookies.txt -X POST http://localhost:8000/api/auth/logout -H "Content-Type: application/json" -d "{}"
echo.
del cookies.txt
