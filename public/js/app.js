const API = '/api';

async function api(url, options = {}) {
  const res = await fetch(API + url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || 'Request failed');
    error.status = data.status || res.status;
    error.data = data;
    throw error;
  }
  return data;
}

function msg(id, text, color = 'crimson') {
  const el = document.getElementById(id);
  if (el) {
    el.textContent = text;
    el.style.color = color;
  }
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function money(v) {
  return 'LKR ' + Number(v || 0).toLocaleString('en-US');
}

function to24Hour(str) {
  const m = str.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mins = m[2];
  const meridiem = m[3] ? m[3].toLowerCase() : null;
  if (meridiem === 'pm' && h < 12) h += 12;
  if (meridiem === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${mins}`;
}

// Login
const loginForm = document.getElementById('loginForm');
if (loginForm) {
  loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('/login', {
        method: 'POST',
        body: JSON.stringify(formData(loginForm))
      });
      location.href = 'dashboard.html';
    } catch (err) {
      const msgEl = document.getElementById('msg');
      const banner = document.getElementById('blockedBanner');
      if (msgEl) {
        if (err.message && err.message.toLowerCase().includes('blocked')) {
          if (banner) banner.style.display = 'block';
          msgEl.className = 'error';
          msgEl.textContent = 'Your account has been temporarily blocked.';
        } else {
          msgEl.className = 'error';
          msgEl.textContent = err.message;
        }
      }
    }
  });
}

// Register
const registerForm = document.getElementById('registerForm');
if (registerForm) {
  registerForm.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('/register', {
        method: 'POST',
        body: JSON.stringify(formData(registerForm))
      });
      location.href = 'dashboard.html';
    } catch (err) {
      msg('msg', err.message);
    }
  });
}

// Load Doctors
async function loadDoctors() {
  const list = document.getElementById('doctorList');
  if (!list) return;
  const q = document.getElementById('doctorSearch')?.value || '';
  try {
    const [{ user }, doctors] = await Promise.all([
      api('/me').catch(() => ({ user: null })),
      api('/doctors?q=' + encodeURIComponent(q))
    ]);

    const bookHref = user ? 'dashboard.html' : 'login.html';
    const bookText = user ? 'Book Appointment' : 'Login to book';

    list.innerHTML = doctors.map(d => `
      <div class="card">
        <h3>${esc(d.full_name)}</h3>
        <p><b>${esc(d.specialization)}</b></p>
        <p>Clinic: ${esc(d.clinic_name || 'ClinicCare Main Clinic')}</p>
        <p>${esc(d.consultation_type)} · ${money(d.fee)}</p>
        <p>Available Slots: ${esc(d.availability_text)}</p>
        <a class="btn" href="${bookHref}">${bookText}</a>
      </div>
    `).join('') || '<p>No doctors found matching your search.</p>';
  } catch (e) {
    list.innerHTML = '<p>Could not load doctors.</p>';
  }
}

if (document.getElementById('doctorList')) {
  loadDoctors();
  document.getElementById('doctorSearch').addEventListener('input', loadDoctors);
}

// Dashboard
async function loadDashboard() {
  const content = document.getElementById('content');
  const banner = document.getElementById('blockedBanner');
  if (!content) return;
  try {
    const { user } = await api('/me');
    if (!user) {
      location.href = 'login.html';
      return;
    }

    if (user.active === 0 || user.active === false) {
      if (banner) banner.style.display = 'block';
    } else {
      if (banner) banner.style.display = 'none';
    }

    document.getElementById('welcome').textContent = `Welcome back, ${user.full_name}`;
    const appointments = await api('/appointments');
    const services = await api('/services');

    if (user.role === 'patient') {
      const doctors = await api('/doctors');
      const now = new Date();

      const upcomingAppts = appointments.filter(a => {
        const dt = new Date(`${a.appointment_date?.slice(0, 10)}T${a.appointment_time}`);
        return dt >= now && a.status !== 'Completed' && a.status !== 'Cancelled';
      });

      const previousAppts = appointments.filter(a => {
        const dt = new Date(`${a.appointment_date?.slice(0, 10)}T${a.appointment_time}`);
        return dt < now || a.status === 'Completed' || a.status === 'Cancelled';
      });

      const notifications = appointments.slice(0, 5).map(a => {
        const dStr = a.appointment_date?.slice(0, 10);
        const tStr = String(a.appointment_time).slice(0, 5);
        if (a.status === 'Confirmed') return `✅ Your appointment with <b>Dr. ${esc(a.doctor_name)}</b> on <b>${dStr} at ${tStr}</b> has been <b>Confirmed</b> by the admin.`;
        if (a.status === 'Cancelled') return `❌ Your appointment with <b>Dr. ${esc(a.doctor_name)}</b> on <b>${dStr} at ${tStr}</b> was <b>Cancelled</b>.`;
        if (a.status === 'Completed') return `🩺 Your consultation with <b>Dr. ${esc(a.doctor_name)}</b> on <b>${dStr}</b> has been marked <b>Completed</b>.`;
        return `⏳ Appointment request with <b>Dr. ${esc(a.doctor_name)}</b> for <b>${dStr} at ${tStr}</b> is awaiting confirmation.`;
      });

      const renderPatientRows = (list) => list.map(a => `
        <tr>
          <td>${esc(a.appointment_date?.slice(0, 10))}</td>
          <td>${esc(String(a.appointment_time).slice(0, 5))}</td>
          <td>${esc(a.doctor_name || '')}</td>
          <td>${esc(a.consultation_type || 'In-person')}</td>
          <td><b>${esc(a.status)}</b></td>
        </tr>
      `).join('');

      content.innerHTML = `
        <div class="cards">
          <div class="card">
            <h3>🔔 Notifications & Reminders</h3>
            ${notifications.length ? `
              <ul style="padding-left:18px; font-size:14px;">
                ${notifications.map(n => `<li style="margin-bottom:6px;">${n}</li>`).join('')}
              </ul>
            ` : '<p>No new notifications.</p>'}
          </div>
          <div class="card">
            <h3>🏥 Available Healthcare Services</h3>
            <ul style="padding-left:18px; font-size:14px;">
              ${services.map(s => `<li style="margin-bottom:4px;"><b>${esc(s.service_name)}</b>: ${esc(s.description)}</li>`).join('')}
            </ul>
          </div>
        </div>

        <div class="card">
          <h2>📅 Book an Appointment & Secure Payment</h2>
          <form id="bookingForm">
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <select name="doctor_id" id="doctorSelect" required style="flex:1; min-width:280px;">
                <option value="">Select Doctor & Specialisation</option>
                ${doctors.map(d => `<option value="${d.id}" data-avail="${esc(d.availability_text)}" data-clinic="${esc(d.clinic_name)}" data-fee="${d.fee}">${esc(d.full_name)} — ${esc(d.specialization)} (${money(d.fee)})</option>`).join('')}
              </select>
            </div>
            <div id="docAvailHint" style="margin:8px 2px; font-size:13px; color:#0f4c75; background:#f0f7fb; padding:8px; border-radius:4px; display:none;"></div>
            
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
              <input name="appointment_date" type="date" required>
              <input name="appointment_time" id="apptTimeInput" type="time" required>
              <select name="consultation_type">
                <option>In-person</option>
                <option>Online</option>
              </select>
            </div>

            <div style="margin-top:8px;">
              <textarea name="patient_note" placeholder="Symptoms or appointment note (optional)" rows="2" style="width:100%; max-width:480px; font-family:inherit;"></textarea>
            </div>

            <div style="margin-top:12px; background:#f8fbfd; padding:12px; border:1px solid #d1e3ed; border-radius:6px; max-width:480px;">
              <h4 style="margin-top:0; color:#0f4c75;">💳 Credit / Debit Card Payment</h4>
              <div style="display:flex; flex-direction:column; gap:6px;">
                <input type="text" placeholder="Cardholder Name" required style="padding:6px;">
                <input type="text" placeholder="Card Number (4111 2222 3333 4444)" maxlength="19" required style="padding:6px;">
                <div style="display:flex; gap:6px;">
                  <input type="text" placeholder="MM/YY" maxlength="5" required style="padding:6px; flex:1;">
                  <input type="password" placeholder="CVV" maxlength="4" required style="padding:6px; flex:1;">
                </div>
              </div>
            </div>

            <div style="margin-top:12px;">
              <button type="submit">Pay & Confirm Booking</button>
            </div>
          </form>
          <p id="bookingMsg" style="font-weight:bold; margin-top:5px;"></p>
        </div>

        <div class="card">
          <h2>🗓️ Upcoming Appointments</h2>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Doctor</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${renderPatientRows(upcomingAppts) || '<tr><td colspan="5">No upcoming appointments scheduled.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="card">
          <h2>📋 Previous & Past Appointments</h2>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Doctor</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${renderPatientRows(previousAppts) || '<tr><td colspan="5">No previous appointments found.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;

      const docSelect = document.getElementById('doctorSelect');
      const timeInput = document.getElementById('apptTimeInput');
      const availHint = document.getElementById('docAvailHint');
      docSelect.addEventListener('change', () => {
        const opt = docSelect.selectedOptions[0];
        const avail = opt?.dataset.avail || '';
        const clinic = opt?.dataset.clinic || 'ClinicCare Main Clinic';
        const fee = opt?.dataset.fee ? money(opt.dataset.fee) : '';
        if (avail) {
          availHint.style.display = 'block';
          availHint.innerHTML = `<b>Doctor Profile:</b> ${esc(opt.textContent)}<br><b>Clinic Location:</b> ${esc(clinic)} | <b>Fee:</b> ${fee}<br><b>Available Time Slots:</b> ${esc(avail)}`;
        } else {
          availHint.style.display = 'none';
        }
      });

      document.getElementById('bookingForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('/appointments', {
            method: 'POST',
            body: JSON.stringify(formData(e.target))
          });
          msg('bookingMsg', 'Payment successful & appointment booked!', 'green');
          setTimeout(() => loadDashboard(), 1000);
        } catch (err) {
          msg('bookingMsg', err.message);
        }
      });
      return;
    }

    // Doctor & Admin Views
    const groupedAppts = {};
    appointments.forEach(a => {
      const docName = a.doctor_name || 'General Doctor';
      if (!groupedAppts[docName]) groupedAppts[docName] = [];
      groupedAppts[docName].push(a);
    });

    let appointmentsHTML = '';
    for (const [docName, appts] of Object.entries(groupedAppts)) {
      appts.sort((a, b) => new Date(`${a.appointment_date} ${a.appointment_time}`) - new Date(`${b.appointment_date} ${b.appointment_time}`));
      appointmentsHTML += `
        <div style="margin-bottom: 25px;">
          <h3 style="color: #0f4c75; border-bottom: 2px solid #0d8abc; padding-bottom: 5px;">👨‍⚕️ Dr. ${esc(docName)}</h3>
          <table>
            <thead>
              <tr><th>Date</th><th>Time</th><th>Patient</th><th>Type</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${appts.map(a => `
                <tr>
                  <td>${esc(a.appointment_date?.slice(0, 10))}</td>
                  <td>${esc(String(a.appointment_time).slice(0, 5))}</td>
                  <td>${esc(a.patient_name || '')}</td>
                  <td>${esc(a.consultation_type || 'In-person')}</td>
                  <td><b>${esc(a.status)}</b></td>
                  <td>
                    ${user.role === 'admin' ? `
                      ${a.status === 'Pending' ? `<button onclick="setStatus(${a.id},'Confirmed')" style="background:#10b981;padding:5px 8px;">Confirm</button>` : ''}
                      <button onclick="deleteAppt(${a.id})" style="background:#ef4444;padding:5px 8px;">Delete</button>
                    ` : ''}
                    ${user.role === 'doctor' && a.status === 'Confirmed' ? `<button onclick="setStatus(${a.id},'Completed')" style="background:#0d8abc;padding:5px 8px;">Complete</button>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    let commonAppointmentsSection = `
      <div class="card">
        <h2>📅 Appointment Management</h2>
        ${appointmentsHTML || '<p>No appointments found.</p>'}
      </div>
    `;

    if (user.role === 'doctor') {
      content.innerHTML = `
        <div class="card">
          <h2>Manage Availability Schedule</h2>
          <form id="availabilityForm">
            <input name="availability_text" placeholder="e.g. Mon-Fri 09:00-16:00" style="width:300px;" required>
            <button type="submit">Update Schedule</button>
          </form>
          <p id="availabilityMsg"></p>
        </div>
        ${commonAppointmentsSection}
      `;
      document.getElementById('availabilityForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('/doctor/availability', { method: 'PATCH', body: JSON.stringify(formData(e.target)) });
          msg('availabilityMsg', 'Availability schedule updated.', 'green');
        } catch (err) {
          msg('availabilityMsg', err.message);
        }
      });
    } else {
      // ADMIN VIEW (Clean layout without top sub-nav bar)
      const summary = await api('/admin/summary');
      const users = await api('/admin/users');
      const supportRequests = await api('/support').catch(() => []);

      const doctorsList = users.filter(u => u.role === 'doctor');
      const patientsList = users.filter(u => u.role === 'patient');

      const reportData = {};
      appointments.forEach(a => {
        const dName = a.doctor_name || 'General Doctor';
        if (!reportData[dName]) reportData[dName] = { completed: 0, cancelled: 0 };
        if (a.status === 'Completed') reportData[dName].completed++;
        if (a.status === 'Cancelled') reportData[dName].cancelled++;
      });

      content.innerHTML = `
        <div class="cards">
          <div class="card"><h2>${summary.users}</h2><p>Total Users</p></div>
          <div class="card"><h2>${summary.doctors}</h2><p>Doctors</p></div>
          <div class="card"><h2>${summary.appointments}</h2><p>Appointments</p></div>
          <div class="card"><h2>${money(summary.revenue)}</h2><p>Total Revenue</p></div>
        </div>

        <div class="card" style="background:#e8f6f8; border-left: 5px solid #0d8abc;">
          <h2>📊 Financial & Business Summary</h2>
          <p><b>Total System Bookings:</b> ${summary.appointments}</p>
          <p><b>Pending Approvals:</b> ${summary.pending}</p>
          <p><b>Confirmed / Completed Revenue:</b> ${money(summary.revenue)}</p>
        </div>

        ${commonAppointmentsSection}

        <div class="card">
          <h2 id="doctorFormTitle">Add Doctor Record</h2>
          <form id="doctorForm">
            <input type="hidden" name="id" id="docId">
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px;">
              <input name="full_name" id="docName" placeholder="Doctor name" required>
              <input name="email" id="docEmail" type="email" placeholder="Email" required>
              <input name="password" id="docPass" type="password" placeholder="Temporary password (8+)" minlength="8" required>
              <input name="phone" id="docPhone" placeholder="Phone">
              <input name="specialization" id="docSpec" placeholder="Specialization" required>
              <input name="clinic_name" id="docClinic" placeholder="Clinic name">
              <select name="consultation_type" id="docType">
                <option>In-person</option>
                <option>Online</option>
                <option>Both</option>
              </select>
              <input name="fee" id="docFee" type="number" placeholder="Consultation fee">
              <input name="availability_text" id="docAvail" placeholder="Availability e.g. Mon-Fri 09:00-16:00">
            </div>
            <button id="docSubmitBtn" style="margin-top:10px;">Create Doctor</button>
            <button type="button" id="docCancelBtn" onclick="resetDoctorForm()" style="margin-top:10px; background:#647d88; display:none;">Cancel Edit</button>
          </form>
          <p id="doctorMsg" style="margin-top:5px;"></p>
        </div>

        <div class="card">
          <h2 id="patientFormTitle">Add Patient Record</h2>
          <form id="patientForm">
            <input type="hidden" name="id" id="patId">
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px;">
              <input name="full_name" id="patName" placeholder="Patient name" required>
              <input name="email" id="patEmail" type="email" placeholder="Email" required>
              <input name="password" id="patPass" type="password" placeholder="Temporary password (8+)" minlength="8" required>
              <input name="phone" id="patPhone" placeholder="Phone">
            </div>
            <button id="patSubmitBtn" style="margin-top:10px;">Create Patient</button>
            <button type="button" id="patCancelBtn" onclick="resetPatientForm()" style="margin-top:10px; background:#647d88; display:none;">Cancel Edit</button>
          </form>
          <p id="patientMsg" style="margin-top:5px;"></p>
        </div>

        <div class="card">
          <h2>Doctor Management & Search</h2>
          <input id="doctorSearchInput" placeholder="Search doctor by name only..." style="width:100%; max-width:350px; margin-bottom:12px;" oninput="filterDoctorsTable()">
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody id="doctorTableBody">
              ${doctorsList.map(u => `
                <tr class="doc-row" data-name="${esc(u.full_name).toLowerCase()}">
                  <td>${esc(u.full_name)}</td>
                  <td>${esc(u.email)}</td>
                  <td>${u.active ? 'Active' : 'Blocked'}</td>
                  <td>
                    <button onclick='editDoctor(${JSON.stringify(u)})' style="background:#0d8abc;padding:5px 8px;">Edit</button>
                    <button onclick="toggleUser(${u.id})" style="background:#647d88;padding:5px 8px;">${u.active ? 'Block' : 'Unblock'}</button>
                    <button onclick="deleteUser(${u.id})" style="background:#ef4444;padding:5px 8px;">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="card">
          <h2>Patient Management & Search</h2>
          <input id="patientSearchInput" placeholder="Search patient by name only..." style="width:100%; max-width:350px; margin-bottom:12px;" oninput="filterPatientsTable()">
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody id="patientTableBody">
              ${patientsList.map(u => `
                <tr class="pat-row" data-name="${esc(u.full_name).toLowerCase()}">
                  <td>${esc(u.full_name)}</td>
                  <td>${esc(u.email)}</td>
                  <td>${u.active ? 'Active' : 'Blocked'}</td>
                  <td>
                    <button onclick='editPatient(${JSON.stringify(u)})' style="background:#0d8abc;padding:5px 8px;">Edit</button>
                    <button onclick="toggleUser(${u.id})" style="background:#647d88;padding:5px 8px;">${u.active ? 'Block' : 'Unblock'}</button>
                    <button onclick="deleteUser(${u.id})" style="background:#ef4444;padding:5px 8px;">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="card">
          <h2>📈 Business Report: Completed & Cancelled Appointments by Doctor</h2>
          <table>
            <thead>
              <tr><th>Doctor</th><th>Completed Consultations</th><th>Cancelled Appointments</th></tr>
            </thead>
            <tbody>
              ${Object.entries(reportData).map(([doc, stats]) => `
                <tr>
                  <td><b>Dr. ${esc(doc)}</b></td>
                  <td style="color:#10b981; font-weight:bold;">${stats.completed}</td>
                  <td style="color:#ef4444; font-weight:bold;">${stats.cancelled}</td>
                </tr>
              `).join('') || '<tr><td colspan="3">No appointment data available for reports.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="card" id="feedbackSection">
          <h2>💬 Patient Feedback & Support Requests</h2>
          ${supportRequests.map(s => `
            <div style="background:#f8fbfd; padding:12px; border-radius:6px; margin-bottom:10px; border-left:4px solid #0d8abc;">
              <p><b>[${esc(s.message_type)}] ${esc(s.subject)}</b> — <i>${esc(s.full_name)} (${esc(s.email)})</i></p>
              <p>${esc(s.message)}</p>
            </div>
          `).join('') || '<p>No feedback or support messages yet.</p>'}
        </div>
      `;

      document.getElementById('doctorForm').addEventListener('submit', async e => {
        e.preventDefault();
        const id = document.getElementById('docId').value;
        const data = formData(e.target);
        try {
          if (id) {
            await api(`/admin/doctors/${id}`, { method: 'PUT', body: JSON.stringify(data) });
            msg('doctorMsg', 'Doctor record updated successfully.', 'green');
          } else {
            await api('/admin/doctors', { method: 'POST', body: JSON.stringify(data) });
            msg('doctorMsg', 'Doctor record added successfully.', 'green');
          }
          resetDoctorForm();
          loadDashboard();
        } catch (err) {
          msg('doctorMsg', err.message);
        }
      });

      document.getElementById('patientForm').addEventListener('submit', async e => {
        e.preventDefault();
        const id = document.getElementById('patId').value;
        const data = formData(e.target);
        try {
          if (id) {
            await api(`/admin/patients/${id}`, { method: 'PUT', body: JSON.stringify(data) });
            msg('patientMsg', 'Patient record updated successfully.', 'green');
          } else {
            await api('/register', { method: 'POST', body: JSON.stringify(data) });
            msg('patientMsg', 'Patient record added successfully.', 'green');
          }
          resetPatientForm();
          loadDashboard();
        } catch (err) {
          msg('patientMsg', err.message);
        }
      });
    }
  } catch (e) {
    content.innerHTML = `<p>${esc(e.message)}</p>`;
  }
}

window.editDoctor = doc => {
  document.getElementById('doctorFormTitle').textContent = 'Update Doctor Record';
  document.getElementById('docId').value = doc.id;
  document.getElementById('docName').value = doc.full_name;
  document.getElementById('docEmail').value = doc.email;
  document.getElementById('docPass').removeAttribute('required');
  document.getElementById('docPass').placeholder = 'Leave blank to keep password';
  document.getElementById('docPhone').value = doc.phone || '';
  document.getElementById('docSpec').value = doc.specialization || '';
  document.getElementById('docClinic').value = doc.clinic_name || '';
  document.getElementById('docType').value = doc.consultation_type || 'In-person';
  document.getElementById('docFee').value = doc.fee || '';
  document.getElementById('docAvail').value = doc.availability_text || '';
  document.getElementById('docSubmitBtn').textContent = 'Update Doctor';
  document.getElementById('docCancelBtn').style.display = 'inline-block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.resetDoctorForm = () => {
  document.getElementById('doctorFormTitle').textContent = 'Add Doctor Record';
  document.getElementById('doctorForm').reset();
  document.getElementById('docId').value = '';
  document.getElementById('docPass').setAttribute('required', 'true');
  document.getElementById('docPass').placeholder = 'Temporary password (8+)';
  document.getElementById('docSubmitBtn').textContent = 'Create Doctor';
  document.getElementById('docCancelBtn').style.display = 'none';
};

window.editPatient = pat => {
  document.getElementById('patientFormTitle').textContent = 'Update Patient Record';
  document.getElementById('patId').value = pat.id;
  document.getElementById('patName').value = pat.full_name;
  document.getElementById('patEmail').value = pat.email;
  document.getElementById('patPass').removeAttribute('required');
  document.getElementById('patPass').placeholder = 'Leave blank to keep password';
  document.getElementById('patPhone').value = pat.phone || '';
  document.getElementById('patSubmitBtn').textContent = 'Update Patient';
  document.getElementById('patCancelBtn').style.display = 'inline-block';
  window.scrollTo({ top: 300, behavior: 'smooth' });
};

window.resetPatientForm = () => {
  document.getElementById('patientFormTitle').textContent = 'Add Patient Record';
  document.getElementById('patientForm').reset();
  document.getElementById('patId').value = '';
  document.getElementById('patPass').setAttribute('required', 'true');
  document.getElementById('patPass').placeholder = 'Temporary password (8+)';
  document.getElementById('patSubmitBtn').textContent = 'Create Patient';
  document.getElementById('patCancelBtn').style.display = 'none';
};

window.setStatus = async (id, status) => {
  try {
    await api(`/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    loadDashboard();
  } catch (e) { alert(e.message); }
};

window.deleteAppt = async id => {
  if (!confirm('Permanently delete this appointment?')) return;
  try {
    await api(`/admin/appointments/${id}`, { method: 'DELETE' });
    loadDashboard();
  } catch (e) { alert(e.image_363a66 || e.message); }
};

window.toggleUser = async id => {
  try {
    await api(`/admin/users/${id}/toggle`, { method: 'PATCH' });
    loadDashboard();
  } catch (e) { alert(e.message); }
};

window.deleteUser = async id => {
  if (!confirm('Delete this user? This will also remove associated records.')) return;
  try {
    await api(`/admin/users/${id}`, { method: 'DELETE' });
    loadDashboard();
  } catch (e) { alert(e.message); }
};

window.filterDoctorsTable = () => {
  const query = document.getElementById('doctorSearchInput').value.toLowerCase();
  document.querySelectorAll('.doc-row').forEach(row => {
    const name = row.getAttribute('data-name');
    row.style.display = name.includes(query) ? '' : 'none';
  });
};

window.filterPatientsTable = () => {
  const query = document.getElementById('patientSearchInput').value.toLowerCase();
  document.querySelectorAll('.pat-row').forEach(row => {
    const name = row.getAttribute('data-name');
    row.style.display = name.includes(query) ? '' : 'none';
  });
};

if (document.getElementById('content')) loadDashboard();

const logout = document.getElementById('logout');
if (logout) {
  logout.onclick = async () => {
    await api('/logout', { method: 'POST' });
    location.href = 'index.html';
  };
}