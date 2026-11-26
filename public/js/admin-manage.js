const API = '/api';

async function api(url, options = {}) {
    const response = await fetch(API + url, {
        credentials: 'same-origin',
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        },
        ...options
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || 'Request failed');
    }

    return data;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[character]));

let doctors = [];
let patients = [];
let appointments = [];
let services = [];

function money(value) {
    return 'LKR ' + Number(value || 0).toLocaleString();
}

async function init() {
    try {
        const me = await api('/me');

        if (!me.user || me.user.role !== 'admin') {
            alert('Administrator login required.');
            location.href = 'login.html';
            return;
        }

        [doctors, patients, appointments, services] = await Promise.all([
            api('/admin/doctors'),
            api('/admin/patients'),
            api('/appointments'),
            api('/services')
        ]);

        render();

    } catch (error) {
        alert(error.message);
    }
}

function render() {
    document.getElementById('doctors').innerHTML = `
        <table>
            <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Specialization</th>
                <th>Clinic</th>
                <th>Consultation</th>
                <th>Fee</th>
                <th>Availability</th>
                <th>Active</th>
                <th>Actions</th>
            </tr>

            ${doctors.map(d => `
                <tr>
                    <td>${esc(d.full_name)}</td>
                    <td>${esc(d.email)}</td>
                    <td>${esc(d.phone)}</td>
                    <td>${esc(d.specialization)}</td>
                    <td>${esc(d.clinic_name)}</td>
                    <td>${esc(d.consultation_type)}</td>
                    <td>${money(d.fee)}</td>
                    <td>${esc(d.availability_text)}</td>
                    <td>${d.active ? 'Yes' : 'No'}</td>
                    <td>
                        <button onclick="editDoctor(${d.id})">Edit</button>
                        <button class="cancel" onclick="toggleUser(${d.id})">Toggle</button>
                    </td>
                </tr>
            `).join('')}
        </table>
    `;

    document.getElementById('patients').innerHTML = `
        <table>
            <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Active</th>
                <th>Created</th>
                <th>Actions</th>
            </tr>

            ${patients.map(p => `
                <tr>
                    <td>${esc(p.full_name)}</td>
                    <td>${esc(p.email)}</td>
                    <td>${esc(p.phone)}</td>
                    <td>${p.active ? 'Yes' : 'No'}</td>
                    <td>${esc(String(p.created_at || '').slice(0, 10))}</td>
                    <td>
                        <button onclick="editPatient(${p.id})">Edit</button>
                        <button class="cancel" onclick="toggleUser(${p.id})">Toggle</button>
                    </td>
                </tr>
            `).join('')}
        </table>
    `;

    document.getElementById('appointments').innerHTML = `
        <table>
            <tr>
                <th>ID</th>
                <th>Date</th>
                <th>Time</th>
                <th>Patient</th>
                <th>Doctor</th>
                <th>Service</th>
                <th>Type</th>
                <th>Status</th>
                <th>Note</th>
                <th>Actions</th>
            </tr>

            ${appointments.map(a => `
                <tr>
                    <td>${a.id}</td>
                    <td>${esc(String(a.appointment_date).slice(0, 10))}</td>
                    <td>${esc(String(a.appointment_time).slice(0, 5))}</td>
                    <td>${esc(a.patient_name)}</td>
                    <td>${esc(a.doctor_name)}</td>
                    <td>${esc(a.service_name || '')}</td>
                    <td>${esc(a.consultation_type)}</td>
                    <td>${esc(a.status)}</td>
                    <td>${esc(a.patient_note)}</td>
                    <td>
                        <button onclick="editAppointment(${a.id})">Edit</button>
                    </td>
                </tr>
            `).join('')}
        </table>
    `;
}

function formToJSON(form) {
    return Object.fromEntries(new FormData(form).entries());
}
window.editDoctor = id => {
    const doctor = doctors.find(d => d.id === id);

    document.getElementById('doctorEditor').innerHTML = `
        <div class="editor">
            <h3>Edit Doctor #${id}</h3>

            <form id="df" class="grid">
                <input name="full_name"
                    value="${esc(doctor.full_name)}"
                    placeholder="Full name" required>

                <input name="email" type="email"
                    value="${esc(doctor.email)}" required>

                <input name="phone"
                    value="${esc(doctor.phone || '')}"
                    placeholder="Phone">

                <input name="specialization"
                    value="${esc(doctor.specialization)}"
                    placeholder="Specialization" required>

                <input name="clinic_name"
                    value="${esc(doctor.clinic_name)}"
                    placeholder="Clinic name">

                <select name="consultation_type">
                    <option ${doctor.consultation_type === 'In-person' ? 'selected' : ''}>In-person</option>
                    <option ${doctor.consultation_type === 'Online' ? 'selected' : ''}>Online</option>
                    <option ${doctor.consultation_type === 'Both' ? 'selected' : ''}>Both</option>
                </select>

                <input name="fee" type="number"
                    value="${doctor.fee}" placeholder="Consultation fee">

                <input name="availability_text"
                    value="${esc(doctor.availability_text)}"
                    placeholder="Availability">

                <button type="submit">Save Doctor</button>

                <button type="button" class="cancel"
                    onclick="document.getElementById('doctorEditor').innerHTML=''">
                    Close
                </button>
            </form>

            <p id="dmsg"></p>
        </div>
    `;

    document.getElementById('df').onsubmit = async event => {
        event.preventDefault();

        try {
            await api('/admin/doctors/' + id, {
                method: 'PUT',
                body: JSON.stringify(formToJSON(event.target))
            });

            document.getElementById('dmsg').textContent =
                'Doctor record updated successfully.';

            await init();

        } catch (error) {
            document.getElementById('dmsg').textContent = error.message;
        }
    };
};
window.editPatient = id => {
    const patient = patients.find(p => p.id === id);

    document.getElementById('patientEditor').innerHTML = `
        <div class="editor">
            <h3>Edit Patient #${id}</h3>

            <form id="pf" class="grid">
                <input name="full_name"
                    value="${esc(patient.full_name)}"
                    placeholder="Full name" required>

                <input name="email" type="email"
                    value="${esc(patient.email)}" required>

                <input name="phone"
                    value="${esc(patient.phone || '')}"
                    placeholder="Phone">

                <button type="submit">Save Patient</button>

                <button type="button" class="cancel"
                    onclick="document.getElementById('patientEditor').innerHTML=''">
                    Close
                </button>
            </form>

            <p id="pmsg"></p>
        </div>
    `;

    document.getElementById('pf').onsubmit = async event => {
        event.preventDefault();

        try {
            await api('/admin/patients/' + id, {
                method: 'PUT',
                body: JSON.stringify(formToJSON(event.target))
            });

            document.getElementById('pmsg').textContent =
                'Patient record updated successfully.';

            await init();

        } catch (error) {
            document.getElementById('pmsg').textContent = error.message;
        }
    };
};
window.editAppointment = id => {
    const appointment = appointments.find(a => a.id === id);

    document.getElementById('appointmentEditor').innerHTML = `
        <div class="editor">
            <h3>Edit Appointment #${id}</h3>

            <form id="af" class="grid">

                <select name="patient_id" required>
                    ${patients.map(p => `
                        <option value="${p.id}"
                            ${p.id === appointment.patient_id ? 'selected' : ''}>
                            ${esc(p.full_name)}
                        </option>
                    `).join('')}
                </select>

                <select name="doctor_id" required>
                    ${doctors.map(d => `
                        <option value="${d.id}"
                            ${d.id === appointment.doctor_id ? 'selected' : ''}>
                            ${esc(d.full_name)} (${esc(d.specialization)})
                        </option>
                    `).join('')}
                </select>

                <select name="service_id">
                    <option value="">No service</option>
                    ${services.map(s => `
                        <option value="${s.id}"
                            ${s.id === appointment.service_id ? 'selected' : ''}>
                            ${esc(s.service_name)}
                        </option>
                    `).join('')}
                </select>

                <input name="appointment_date"
                    type="date"
                    value="${String(appointment.appointment_date).slice(0, 10)}"
                    required>

                <input name="appointment_time"
                    type="time"
                    value="${String(appointment.appointment_time).slice(0, 5)}"
                    required>

                <select name="consultation_type">
                    <option ${appointment.consultation_type === 'In-person' ? 'selected' : ''}>In-person</option>
                    <option ${appointment.consultation_type === 'Online' ? 'selected' : ''}>Online</option>
                    <option ${appointment.consultation_type === 'Both' ? 'selected' : ''}>Both</option>
                </select>

                <select name="status">
                    <option ${appointment.status === 'Pending' ? 'selected' : ''}>Pending</option>
                    <option ${appointment.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
                    <option ${appointment.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                    <option ${appointment.status === 'Completed' ? 'selected' : ''}>Completed</option>
                </select>

                <textarea name="patient_note"
                    placeholder="Patient note">${esc(appointment.patient_note || '')}</textarea>

                <button type="submit">Save Appointment</button>

                <button type="button" class="cancel"
                    onclick="document.getElementById('appointmentEditor').innerHTML=''">
                    Close
                </button>

            </form>

            <p id="amsg"></p>
        </div>
    `;

    document.getElementById('af').onsubmit = async event => {
        event.preventDefault();

        try {
            await api('/admin/appointments/' + id, {
                method: 'PUT',
                body: JSON.stringify(formToJSON(event.target))
            });

            document.getElementById('amsg').textContent =
                'Appointment updated successfully.';

            await init();

        } catch (error) {
            document.getElementById('amsg').textContent = error.message;
        }
    };
};
window.toggleUser = async id => {
    try {
        await api('/admin/users/' + id + '/toggle', {
            method: 'PATCH'
        });

        await init();

    } catch (error) {
        alert(error.message);
    }
};

document.getElementById('logout').onclick = async () => {
    await api('/logout', {
        method: 'POST'
    });

    location.href = 'index.html';
};

init();