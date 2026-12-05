# Techno Dorbit CRM

Clean light-theme Agency CRM built with **React**, **Node.js (Express)**, and **MySQL (XAMPP)**.

## Features
- **Dashboard**: Today, Monthly, and Yearly earnings calculated from generated invoices, monthly Earnings vs Expenses chart, due follow-up alerts, active projects, and recent invoices.
- **Leads**: Add leads (Name, Phone, Email, Note), schedule follow-up call reminders with live due alerts (*"Follow-up Time Done — Call Client Now"*), and mark deals as **Deal Done** to move them into Customers.
- **Customers**: View and filter customers by Category, plus Admin **Manage Categories** to add or delete categories.
- **Projects & PDF Invoices**: Track active projects, change stages (`Planning` -> `Design` -> `Development` -> `Review` -> `Completed`), and generate & download branded **Techno Dorbit PDF Invoices** when a project is completed.
- **Partner Wallet**: Track monthly and total deposits for the 3 partners (editable partner names).
- **Expenses**: Track company expenses by month and category.

## Setup & Run (XAMPP MySQL)
1. Open **XAMPP Control Panel** and start **MySQL** (port `3306`).
2. Check `server/.env` (pre-configured for XAMPP defaults: `DB_HOST=127.0.0.1`, `DB_USER=root`, `DB_PASSWORD=`, `DB_NAME=techno_dorbit_crm`).
   - On startup, the Node server automatically creates the `techno_dorbit_crm` database, all tables, default categories, and 3 default partners. (Or you can manually import `server/schema.sql` in phpMyAdmin.)
3. Install dependencies (first time only):
   ```bash
   npm install
   npm run install:all
   ```
4. Start both API server (`http://localhost:5000`) and React app (`http://localhost:5173`):
   ```bash
   npm run dev
   ```
   Or double-click `start-crm.bat`.
