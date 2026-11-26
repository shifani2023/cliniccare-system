require('dotenv').config();
const express = require('express');
const session = require('express-session');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'development-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 1000 * 60 * 60 * 4
  }
}));
app.use(express.static(path.join(__dirname, 'public')));

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'cliniccare',
  waitForConnections: true,
  connectionLimit: 10
});

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const safeUser = u => ({ id: u.id, full_name: u.full_name, email: u.email, role: u.role, phone: u.phone });

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please log in.' });
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: 'Access denied.' });
    next();
  };
}

function parseTimeToMins(str) {
  const m = str.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  const meridiem = m[3] ? m[3].toLowerCase() : null;
  if (meridiem === 'pm' && h < 12) h += 12;
  if (meridiem === 'am' && h === 12) h = 0;
  return h * 60 + mins;
}

function checkDoctorAvailability(availabilityText, dateStr, timeStr) {
  if (!availabilityText) return { valid: true };
  const text = availabilityText.toLowerCase();

  const day = new Date(`${dateStr}T00:00:00`).getDay(); // 0=Sun .. 6=Sat
  const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const fullDayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const chosenDayName = fullDayNames[day];

  // Check day ranges like Mon-Fri or Mon–Fri, or keywords like Weekdays / Weekends
  if (text.includes('weekday') || /mon\s*[-–]\s*fri/.test(text)) {
    if (day === 0 || day === 6) {
      return {
        valid: false,
        message: `Doctor is unavailable on ${chosenDayName}s. Available schedule: ${availabilityText}.`
      };
    }
  } else if (text.includes('weekend') || /sat\s*[-–]\s*sun/.test(text)) {
    if (day !== 0 && day !== 6) {
      return {
        valid: false,
        message: `Doctor is only available on weekends (${availabilityText}), not on ${chosenDayName}s.`
      };
    }
  } else {
    const dayRangeMatch = text.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s*[-–]\s*(sun|mon|tue|wed|thu|fri|sat)[a-z]*/);
    if (dayRangeMatch) {
      const startDay = dayNames.indexOf(dayRangeMatch[1]);
      const endDay = dayNames.indexOf(dayRangeMatch[2]);
      const inRange = startDay <= endDay
        ? (day >= startDay && day <= endDay)
        : (day >= startDay || day <= endDay);
      if (!inRange) {
        return {
          valid: false,
          message: `Doctor is unavailable on ${chosenDayName}s. Available schedule: ${availabilityText}.`
        };
      }
    } else {
      const mentionedDays = dayNames.filter((d, i) => text.includes(d) || text.includes(fullDayNames[i].toLowerCase()));
      if (mentionedDays.length > 0 && !mentionedDays.includes(dayNames[day])) {
        return {
          valid: false,
          message: `Doctor is unavailable on ${chosenDayName}s. Available schedule: ${availabilityText}.`
        };
      }
    }
  }

  // Check time range supporting both 12-hour (3:30 PM – 6:30 PM) and 24-hour (09:00-16:00)
  const timeMatch = availabilityText.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[-–to]+\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
  if (timeMatch) {
    const startMins = parseTimeToMins(timeMatch[1]);
    const endMins = parseTimeToMins(timeMatch[2]);
    const chosenMins = parseTimeToMins(timeStr.slice(0, 5));
    if (startMins !== null && endMins !== null && chosenMins !== null) {
      if (chosenMins < startMins || chosenMins > endMins) {
        return {
          valid: false,
          message: `Selected time (${timeStr.slice(0, 5)}) is outside the doctor's available hours (${timeMatch[1].trim()} – ${timeMatch[2].trim()}).`
        };
      }
    }
  }

  return { valid: true };
}

async function seedDemo() {
  const demo = [
    ['ClinicCare Administrator', 'admin@cliniccare.test', 'Admin', 'admin'],
    ['Dr. Demo', 'doctor@cliniccare.test', 'Doctor', 'doctor'],
    ['Demo Patient', 'patient@cliniccare.test', 'Patient', 'patient']
  ];
  for (const [name, email, _, role] of demo) {
    const [rows] = await pool.query('SELECT id FROM users WHERE email=?', [email]);
    if (!rows.length) {
      const hash = await bcrypt.hash('Demo123!', 10);
      const [r] = await pool.query('INSERT INTO users(full_name,email,password_hash,role) VALUES(?,?,?,?)', [name, email, hash, role]);
      if (role === 'doctor') {
        await pool.query('INSERT INTO doctor_profiles(user_id,specialization) VALUES(?,?)', [r.insertId, 'General Medicine']);
      }
    }
  }
}
seedDemo().catch(e => console.error('Demo seed error:', e.message));

app.get('/api/me', (req, res) => res.json({ user: req.session.user || null }));

app.post('/api/register', asyncRoute(async (req, res) => {
  const { full_name, email, phone, password } = req.body;
  if (!full_name || !email || !password || password.length < 8) {
    return res.status(400).json({ error: 'Name, email, and password (minimum 8 characters) are required.' });
  }
  const hash = await bcrypt.hash(password, 10);
  try {
    const [r] = await pool.query(
      'INSERT INTO users(full_name,email,phone,password_hash,role) VALUES(?,?,?,?,?)',
      [full_name.trim(), email.trim().toLowerCase(), phone || null, hash, 'patient']
    );
    const user = {
      id: r.insertId,
      full_name: full_name.trim(),
      email: email.trim().toLowerCase(),
      role: 'patient',
      phone: phone || null
    };
    req.session.user = user;
    res.json({ user });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    throw e;
  }
}));

app.post('/api/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  const [rows] = await pool.query('SELECT * FROM users WHERE email=? AND active=1', [email?.trim().toLowerCase()]);
  if (!rows.length || !await bcrypt.compare(password || '', rows[0].password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  req.session.user = safeUser(rows[0]);
  res.json({ user: req.session.user });
}));

app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get('/api/doctors', asyncRoute(async (req, res) => {
  const q = `SELECT u.id,u.full_name,u.email,d.specialization,d.clinic_name,d.consultation_type,d.fee,d.availability_text
             FROM users u JOIN doctor_profiles d ON d.user_id=u.id WHERE u.active=1`;
  const [rows] = await pool.query(q);
  const term = (req.query.q || '').toLowerCase();
  res.json(rows.filter(d => !term || [d.full_name, d.specialization, d.clinic_name].some(x => String(x).toLowerCase().includes(term))));
}));

app.get('/api/services', asyncRoute(async (req, res) => {
  const [r] = await pool.query('SELECT * FROM services WHERE active=1');
  res.json(r);
}));

app.post('/api/appointments', requireRole('patient'), asyncRoute(async (req, res) => {
  const { doctor_id, service_id, appointment_date, appointment_time, consultation_type, patient_note } = req.body;
  if (!doctor_id || !appointment_date || !appointment_time) {
    return res.status(400).json({ error: 'Please select a doctor, date, and time.' });
  }
  const dateTime = new Date(`${appointment_date}T${appointment_time}`);
  if (Number.isNaN(dateTime.getTime()) || dateTime <= new Date()) {
    return res.status(400).json({ error: 'Please choose a future appointment date and time.' });
  }

  const [docRows] = await pool.query('SELECT availability_text FROM doctor_profiles WHERE user_id=?', [doctor_id]);
  if (!docRows.length) {
    return res.status(404).json({ error: 'Selected doctor was not found.' });
  }
  const check = checkDoctorAvailability(docRows[0].availability_text, appointment_date, appointment_time);
  if (!check.valid) {
    return res.status(400).json({ error: check.message });
  }

  try {
    const [r] = await pool.query(
      `INSERT INTO appointments(patient_id,doctor_id,service_id,appointment_date,appointment_time,consultation_type,patient_note)
       VALUES(?,?,?,?,?,?,?)`,
      [req.session.user.id, doctor_id, service_id || null, appointment_date, appointment_time, consultation_type || 'In-person', patient_note || null]
    );
    res.json({ id: r.insertId, message: 'Appointment request submitted.' });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This doctor is already booked at that date and time. Please select a different time slot.' });
    }
    throw e;
  }
}));

app.get('/api/appointments', requireAuth, asyncRoute(async (req, res) => {
  const u = req.session.user;
  let where = '', args = [];
  if (u.role === 'patient') {
    where = 'WHERE a.patient_id=?';
    args = [u.id];
  } else if (u.role === 'doctor') {
    where = 'WHERE a.doctor_id=?';
    args = [u.id];
  }
  const [rows] = await pool.query(
    `SELECT a.*,p.full_name AS patient_name,d.full_name AS doctor_name,s.service_name
     FROM appointments a JOIN users p ON p.id=a.patient_id JOIN users d ON d.id=a.doctor_id
     LEFT JOIN services s ON s.id=a.service_id ${where} ORDER BY a.appointment_date DESC,a.appointment_time DESC`,
    args
  );
  res.json(rows);
}));

app.patch('/api/appointments/:id/cancel', requireAuth, asyncRoute(async (req, res) => {
  const u = req.session.user;
  const [rows] = await pool.query('SELECT * FROM appointments WHERE id=?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Appointment not found.' });
  const a = rows[0];
  if (u.role !== 'admin' && a.patient_id !== u.id) {
    return res.status(403).json({ error: 'You cannot cancel this appointment.' });
  }
  if (a.status === 'Completed') {
    return res.status(400).json({ error: 'Completed appointments cannot be cancelled.' });
  }
  const at = new Date(`${a.appointment_date.toISOString?.().slice(0, 10) || a.appointment_date}T${a.appointment_time}`);
  if (at - new Date() < 24 * 60 * 60 * 1000 && u.role !== 'admin') {
    return res.status(400).json({ error: 'Cancellation is restricted within 24 hours of the appointment.' });
  }
  await pool.query("UPDATE appointments SET status='Cancelled' WHERE id=?", [a.id]);
  res.json({ ok: true });
}));

app.patch('/api/appointments/:id/status', requireRole('doctor', 'admin'), asyncRoute(async (req, res) => {
  const { status } = req.body;
  if (!['Confirmed', 'Completed', 'Cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  const u = req.session.user;
  await pool.query('UPDATE appointments SET status=? WHERE id=? AND (?="admin" OR doctor_id=?)', [status, req.params.id, u.role, u.id]);
  res.json({ ok: true });
}));

app.patch('/api/doctor/availability', requireRole('doctor'), asyncRoute(async (req, res) => {
  const { availability_text } = req.body;
  if (!availability_text) return res.status(400).json({ error: 'Availability is required.' });
  await pool.query('UPDATE doctor_profiles SET availability_text=? WHERE user_id=?', [availability_text, req.session.user.id]);
  res.json({ ok: true });
}));

app.post('/api/support', requireAuth, asyncRoute(async (req, res) => {
  const { message_type, subject, message } = req.body;
  if (!subject || !message) return res.status(400).json({ error: 'Subject and message are required.' });
  await pool.query('INSERT INTO support_messages(user_id,message_type,subject,message) VALUES(?,?,?,?)', [req.session.user.id, message_type || 'Inquiry', subject, message]);
  res.json({ ok: true });
}));

app.get('/api/support', requireRole('admin'), asyncRoute(async (req, res) => {
  const [r] = await pool.query(`SELECT m.*,u.full_name,u.email FROM support_messages m JOIN users u ON u.id=m.user_id ORDER BY m.created_at DESC`);
  res.json(r);
}));

app.get('/api/admin/summary', requireRole('admin'), asyncRoute(async (req, res) => {
  const [[users]] = await pool.query('SELECT COUNT(*) total FROM users');
  const [[doctors]] = await pool.query("SELECT COUNT(*) total FROM users WHERE role='doctor'");
  const [[appointments]] = await pool.query('SELECT COUNT(*) total FROM appointments');
  const [[pending]] = await pool.query("SELECT COUNT(*) total FROM appointments WHERE status='Pending'");
  res.json({ users: users.total, doctors: doctors.total, appointments: appointments.total, pending: pending.total });
}));

app.post('/api/admin/doctors', requireRole('admin'), asyncRoute(async (req, res) => {
  const { full_name, email, password, phone, specialization, clinic_name, consultation_type, fee, availability_text } = req.body;
  if (!full_name || !email || !password || !specialization) {
    return res.status(400).json({ error: 'Name, email, password and specialization are required.' });
  }
  const hash = await bcrypt.hash(password, 10);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.query('INSERT INTO users(full_name,email,phone,password_hash,role) VALUES(?,?,?,?,?)', [full_name, email, phone || null, hash, 'doctor']);
    await conn.query(
      'INSERT INTO doctor_profiles(user_id,specialization,clinic_name,consultation_type,fee,availability_text) VALUES(?,?,?,?,?,?)',
      [r.insertId, specialization, clinic_name || 'ClinicCare Main Clinic', consultation_type || 'In-person', fee || 2500, availability_text || 'Weekdays 09:00-16:00']
    );
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists.' });
    throw e;
  } finally {
    conn.release();
  }
}));

app.get('/api/admin/users', requireRole('admin'), asyncRoute(async (req, res) => {
  const [r] = await pool.query('SELECT id,full_name,email,role,active,created_at FROM users ORDER BY created_at DESC');
  res.json(r);
}));

app.patch('/api/admin/users/:id/toggle', requireRole('admin'), asyncRoute(async (req, res) => {
  await pool.query('UPDATE users SET active=NOT active WHERE id=? AND id<>?', [req.params.id, req.session.user.id]);
  res.json({ ok: true });
}));

// ADMIN RECORD MANAGEMENT API: separated doctor, patient and appointment records
app.get('/api/admin/doctors', requireRole('admin'), asyncRoute(async (req, res) => {
  const [r] = await pool.query(
    `SELECT u.id,u.full_name,u.email,u.phone,u.active,d.specialization,d.clinic_name,d.consultation_type,d.fee,d.availability_text
     FROM users u JOIN doctor_profiles d ON d.user_id=u.id WHERE u.role='doctor' ORDER BY u.full_name`
  );
  res.json(r);
}));

app.get('/api/admin/patients', requireRole('admin'), asyncRoute(async (req, res) => {
  const [r] = await pool.query("SELECT id,full_name,email,phone,active,created_at FROM users WHERE role='patient' ORDER BY full_name");
  res.json(r);
}));

app.put('/api/admin/doctors/:id', requireRole('admin'), asyncRoute(async (req, res) => {
  const { full_name, email, phone, specialization, clinic_name, consultation_type, fee, availability_text } = req.body;
  if (!full_name || !email || !specialization) {
    return res.status(400).json({ error: 'Name, email and specialization are required.' });
  }
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [u] = await c.query("UPDATE users SET full_name=?,email=?,phone=? WHERE id=? AND role='doctor'", [full_name, email, phone || null, req.params.id]);
    if (!u.affectedRows) {
      await c.rollback();
      return res.status(404).json({ error: 'Doctor not found.' });
    }
    await c.query(
      'UPDATE doctor_profiles SET specialization=?,clinic_name=?,consultation_type=?,fee=?,availability_text=? WHERE user_id=?',
      [specialization, clinic_name || '', consultation_type || 'In-person', fee || 0, availability_text || '', req.params.id]
    );
    await c.commit();
    res.json({ ok: true });
  } catch (e) {
    await c.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists.' });
    throw e;
  } finally {
    c.release();
  }
}));

app.put('/api/admin/patients/:id', requireRole('admin'), asyncRoute(async (req, res) => {
  const { full_name, email, phone } = req.body;
  if (!full_name || !email) {
    return res.status(400).json({ error: 'Name and email are required.' });
  }
  try {
    const [r] = await pool.query("UPDATE users SET full_name=?,email=?,phone=? WHERE id=? AND role='patient'", [full_name, email, phone || null, req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Patient not found.' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists.' });
    throw e;
  }
}));

app.put('/api/admin/appointments/:id', requireRole('admin'), asyncRoute(async (req, res) => {
  const { patient_id, doctor_id, service_id, appointment_date, appointment_time, consultation_type, status, patient_note } = req.body;
  if (!patient_id || !doctor_id || !appointment_date || !appointment_time || !status) {
    return res.status(400).json({ error: 'Patient, doctor, date, time and status are required.' });
  }
  if (!['Pending', 'Confirmed', 'Cancelled', 'Completed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  try {
    const [r] = await pool.query(
      'UPDATE appointments SET patient_id=?,doctor_id=?,service_id=?,appointment_date=?,appointment_time=?,consultation_type=?,status=?,patient_note=? WHERE id=?',
      [patient_id, doctor_id, service_id || null, appointment_date, appointment_time, consultation_type || 'In-person', status, patient_note || null, req.params.id]
    );
    if (!r.affectedRows) return res.status(404).json({ error: 'Appointment not found.' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This doctor already has an appointment at this time.' });
    }
    throw e;
  }
}));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Check database connection and server console.' });
});

app.listen(PORT, () => console.log(`ClinicCare running at http://localhost:${PORT}`));