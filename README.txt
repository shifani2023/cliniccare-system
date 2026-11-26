CLINICCARE - HEALTHCARE APPOINTMENT & CLINIC MANAGEMENT MVP
============================================================

STACK
- HTML pages with embedded CSS
- Browser JavaScript
- Node.js + Express backend
- MySQL database (create/import through MySQL Workbench)

FEATURES IN THIS MVP
- Patient registration and login
- Doctor and admin demo login accounts
- Role-based dashboards
- Doctor directory/search
- Appointment booking
- Patient appointment list and cancellation
- Doctor appointment list and availability update
- Admin dashboard: doctor/service management and appointment overview
- Support messages
- Password hashing with bcrypt
- Session-based authentication
- Basic server-side validation

IMPORTANT
This is a coursework prototype, not a production healthcare system.
Do not enter real patient/medical information. Production deployment would
require stronger security, auditing, privacy compliance, backups, secure
configuration, HTTPS, and thorough testing.

SETUP
1. Install Node.js LTS and MySQL.
2. Open MySQL Workbench and run database/cliniccare.sql.
3. In this folder, copy .env.example to .env and set DB_PASSWORD if needed.
4. Open terminal in this folder and run:
   npm install
   npm start
5. Open:
   http://localhost:3001

DEMO ACCOUNTS (password for all: Demo123!)
Admin: admin@cliniccare.test
Doctor: doctor@cliniccare.test
Patient: patient@cliniccare.test

If demo accounts don't work, create a patient account from Register.
For admin/doctor accounts, SQL seeds them using bcrypt hashes generated
when server.js starts (it inserts them if they are not already present).

FILES
- server.js: backend routes, database connection, authentication
- database/cliniccare.sql: schema and sample services/doctors
- public/*.html: interface pages
- public/js/app.js: frontend API and page logic
