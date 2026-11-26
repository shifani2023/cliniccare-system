const API = '/api';

async function api(url, options = {}) {
  const res = await fetch(API + url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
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

const loginForm = document.getElementById('loginForm');
if (loginForm) {
  loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const d = await api('/login', {
        method: 'POST',
        body: JSON.stringify(formData(loginForm))
      });
      location.href = 'dashboard.html';
    } catch (err) {
      msg('msg', err.message);
    }
  });
}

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

async function loadDoctors() {
  const list = document.getElementById('doctorList');
  if (!list) return;
  const q = document.getElementById('doctorSearch')?.value || '';
  try {
    const doctors = await api('/doctors?q=' + encodeURIComponent(q));
    list.innerHTML = doctors.map(d => `
      <div class="card">
        <h3>${esc(d.full_name)}</h3>
        <p><b>${esc(d.specialization)}</b></p>
        <p>${esc(d.clinic_name)}</p>
        <p>${esc(d.consultation_type)} · ${money(d.fee)}</p>
        <p>Availability: ${esc(d.availability_text)}</p>
        <a class="btn" href="login.html">Login to book</a>
      </div>
    `).join('') || '<p>No doctors found.</p>';
  } catch (e) {
    list.innerHTML = '<p>Could not load doctors. Is the server running?</p>';
  }
}

if (document.getElementById('doctorList')) {
  loadDoctors();
  document.getElementById('doctorSearch').addEventListener('input', loadDoctors);
}

async function loadDashboard() {
  const content = document.getElementById('content');
  if (!content) return;
  try {
    const { user } = await api('/me');
    if (!user) {
      location.href = 'login.html';
      return;
    }
    document.getElementById('welcome').textContent = `Welcome, ${user.full_name} (${user.role})`;
    const appointments = await api('/appointments');
    const rows = appointments.map(a => `
      <tr>
        <td>${esc(a.appointment_date?.slice(0, 10) || a.appointment_date)}</td>
        <td>${esc(String(a.appointment_time).slice(0, 5))}</td>
        <td>${esc(a.patient_name || '')}</td>
        <td>${esc(a.doctor_name || '')}</td>
        <td>${esc(a.service_name || 'General')}</td>
        <td>${esc(a.status)}</td>
        <td>
          ${user.role === 'patient' && a.status !== 'Cancelled' && a.status !== 'Completed' ? `<button onclick="cancelAppt(${a.id})">Cancel</button>` : ''}
          ${user.role === 'doctor' && a.status === 'Pending' ? `<button onclick="setStatus(${a.id},'Confirmed')">Confirm</button>` : ''}
          ${user.role === 'doctor' && a.status === 'Confirmed' ? `<button onclick="setStatus(${a.id},'Completed')">Complete</button>` : ''}
        </td>
      </tr>
    `).join('');

    let common = `
      <div class="card">
        <h2>Your Appointments</h2>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Patient</th>
              <th>Doctor</th>
              <th>Service</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="7">No appointments yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    if (user.role === 'patient') {
      const doctors = await api('/doctors');
      content.innerHTML = `
        <div class="cards">
          <div class="card">
            <h3>Patient Portal</h3>
            <p>Book a clinic appointment and review your visits.</p>
            <a class="btn" href="doctors.html">Browse doctors</a>
          </div>
          <div class="card">
            <h3>Support</h3>
            <form id="supportForm">
              <div>
                <select name="message_type">
                  <option>Inquiry</option>
                  <option>Complaint</option>
                  <option>Feedback</option>
                </select>
                <input name="subject" placeholder="Subject" required>
              </div>
              <div>
                <textarea name="message" placeholder="Your message" rows="2" style="width:315px;font-family:inherit;" required></textarea>
              </div>
              <div style="margin:5px;">
                <button>Send message</button>
              </div>
            </form>
            <p id="supportMsg"></p>
          </div>
        </div>
        <div class="card">
          <h2>Book Appointment</h2>
          <form id="bookingForm">
            <select name="doctor_id" id="doctorSelect" required>
              <option value="">Choose doctor</option>
              ${doctors.map(d => `<option value="${d.id}" data-avail="${esc(d.availability_text)}">${esc(d.full_name)} - ${esc(d.specialization)} (${esc(d.availability_text)})</option>`).join('')}
            </select>
            <p id="docAvailHint" style="margin:5px;font-size:13px;color:#0c6b78;font-weight:bold;"></p>
            <div>
              <input name="appointment_date" type="date" required>
              <input name="appointment_time" id="apptTimeInput" type="time" required>
              <select name="consultation_type">
                <option>In-person</option>
                <option>Online</option>
              </select>
            </div>
            <div>
              <textarea name="patient_note" placeholder="Appointment note (optional)" rows="2" style="width:365px;font-family:inherit;"></textarea>
            </div>
            <div style="margin:5px;">
              <button>Request Appointment</button>
            </div>
          </form>
          <p id="bookingMsg"></p>
        </div>
        ${common}
      `;

      const docSelect = document.getElementById('doctorSelect');
      const timeInput = document.getElementById('apptTimeInput');
      const availHint = document.getElementById('docAvailHint');
      docSelect.addEventListener('change', () => {
        const opt = docSelect.selectedOptions[0];
        const avail = opt?.dataset.avail || '';
        availHint.textContent = avail ? `Doctor Availability: ${avail}` : '';
        const match = avail.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[-–to]+\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
        if (match) {
          const min24 = to24Hour(match[1]);
          const max24 = to24Hour(match[2]);
          if (min24) timeInput.min = min24;
          if (max24) timeInput.max = max24;
        } else {
          timeInput.removeAttribute('min');
          timeInput.removeAttribute('max');
        }
      });

      document.getElementById('bookingForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('/appointments', {
            method: 'POST',
            body: JSON.stringify(formData(e.target))
          });
          msg('bookingMsg', 'Appointment request submitted.', 'green');
          loadDashboard();
        } catch (err) {
          msg('bookingMsg', err.message);
        }
      });

      document.getElementById('supportForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('/support', {
            method: 'POST',
            body: JSON.stringify(formData(e.target))
          });
          msg('supportMsg', 'Message submitted.', 'green');
          e.target.reset();
        } catch (err) {
          msg('supportMsg', err.message);
        }
      });
    } else if (user.role === 'doctor') {
      content.innerHTML = `
        <div class="card">
          <h2>Manage Availability</h2>
          <form id="availabilityForm">
            <input name="availability_text" placeholder="e.g. Mon-Fri 09:00-16:00" required>
            <button>Update</button>
          </form>
          <p id="availabilityMsg"></p>
        </div>
        ${common}
      `;
      document.getElementById('availabilityForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('/doctor/availability', {
            method: 'PATCH',
            body: JSON.stringify(formData(e.target))
          });
          msg('availabilityMsg', 'Availability updated.', 'green');
        } catch (err) {
          msg('availabilityMsg', err.message);
        }
      });
    } else {
      const summary = await api('/admin/summary');
      const users = await api('/admin/users');
      const support = await api('/support');
      content.innerHTML = `
        <div class="cards">
          <div class="card"><h2>${summary.users}</h2><p>Total users</p></div>
          <div class="card"><h2>${summary.doctors}</h2><p>Doctors</p></div>
          <div class="card"><h2>${summary.appointments}</h2><p>Appointments</p></div>
          <div class="card"><h2>${summary.pending}</h2><p>Pending appointments</p></div>
        </div>
        <div class="card">
          <h2>Add Doctor</h2>
          <form id="doctorForm">
            <input name="full_name" placeholder="Doctor name" required>
            <input name="email" type="email" placeholder="Email" required>
            <input name="password" type="password" placeholder="Temporary password (8+)" minlength="8" required>
            <input name="phone" placeholder="Phone">
            <input name="specialization" placeholder="Specialization" required>
            <input name="clinic_name" placeholder="Clinic name">
            <select name="consultation_type">
              <option>In-person</option>
              <option>Online</option>
              <option>Both</option>
            </select>
            <input name="fee" type="number" placeholder="Consultation fee">
            <input name="availability_text" placeholder="Availability">
            <button>Create doctor</button>
          </form>
          <p id="doctorMsg"></p>
        </div>
        <div class="card">
          <h2>User management</h2>
          <table>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Active</th>
            </tr>
            ${users.map(u => `
              <tr>
                <td>${esc(u.full_name)}</td>
                <td>${esc(u.email)}</td>
                <td>${esc(u.role)}</td>
                <td><button onclick="toggleUser(${u.id})">${u.active ? 'Yes' : 'No'}</button></td>
              </tr>
            `).join('')}
          </table>
        </div>
        <div class="card">
          <h2>Support requests</h2>
          ${support.map(s => `
            <p><b>${esc(s.message_type)} - ${esc(s.subject)}</b> (${esc(s.full_name)})<br>${esc(s.message)}</p><hr>
          `).join('') || 'No messages yet.'}
        </div>
        ${common}
      `;
      document.getElementById('doctorForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('/admin/doctors', {
            method: 'POST',
            body: JSON.stringify(formData(e.target))
          });
          msg('doctorMsg', 'Doctor added.', 'green');
          loadDashboard();
        } catch (err) {
          msg('doctorMsg', err.message);
        }
      });
    }
  } catch (e) {
    content.innerHTML = `<p>${esc(e.message)}</p>`;
  }
}

window.cancelAppt = async id => {
  if (!confirm('Cancel this appointment?')) return;
  try {
    await api(`/appointments/${id}/cancel`, { method: 'PATCH' });
    loadDashboard();
  } catch (e) {
    alert(e.message);
  }
};

window.setStatus = async (id, status) => {
  try {
    await api(`/appointments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    loadDashboard();
  } catch (e) {
    alert(e.message);
  }
};

window.toggleUser = async id => {
  try {
    await api(`/admin/users/${id}/toggle`, { method: 'PATCH' });
    loadDashboard();
  } catch (e) {
    alert(e.message);
  }
};

if (document.getElementById('content')) loadDashboard();

const logout = document.getElementById('logout');
if (logout) {
  logout.onclick = async () => {
    await api('/logout', { method: 'POST' });
    location.href = 'index.html';
  };
}