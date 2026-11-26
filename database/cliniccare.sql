CREATE DATABASE IF NOT EXISTS cliniccare
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cliniccare;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(30),
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('patient','doctor','admin') NOT NULL DEFAULT 'patient',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS services (
  id INT AUTO_INCREMENT PRIMARY KEY,
  service_name VARCHAR(120) NOT NULL,
  description TEXT,
  active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS doctor_profiles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  specialization VARCHAR(120) NOT NULL,
  clinic_name VARCHAR(120) NOT NULL DEFAULT 'ClinicCare Main Clinic',
  consultation_type VARCHAR(80) NOT NULL DEFAULT 'In-person',
  fee DECIMAL(10,2) NOT NULL DEFAULT 2500.00,
  availability_text VARCHAR(255) DEFAULT 'Weekdays 09:00-16:00',
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  doctor_id INT NOT NULL,
  service_id INT NULL,
  appointment_date DATE NOT NULL,
  appointment_time TIME NOT NULL,
  consultation_type VARCHAR(80) NOT NULL DEFAULT 'In-person',
  status ENUM('Pending','Confirmed','Cancelled','Completed') NOT NULL DEFAULT 'Pending',
  patient_note VARCHAR(500),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (doctor_id) REFERENCES users(id),
  FOREIGN KEY (service_id) REFERENCES services(id),
  UNIQUE KEY unique_doctor_slot (doctor_id, appointment_date, appointment_time)
);

CREATE TABLE IF NOT EXISTS support_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  message_type ENUM('Inquiry','Complaint','Feedback') NOT NULL DEFAULT 'Inquiry',
  subject VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('Open','Reviewed','Closed') NOT NULL DEFAULT 'Open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

INSERT IGNORE INTO services (id, service_name, description) VALUES
(1,'General Consultation','General medical consultation'),
(2,'Cardiology','Heart and cardiovascular care'),
(3,'Dermatology','Skin and dermatological consultation'),
(4,'Pediatrics','Healthcare for children'),
(5,'Dental Care','Dental examination and care');
