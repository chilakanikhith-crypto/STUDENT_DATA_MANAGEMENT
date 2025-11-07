/*
  script.js
  Shared logic: localStorage-based "backend", auth (sessionStorage), and UI rendering.
*/

const LS = {
  users: 'csm_users',
  students: 'csm_students',
  events: 'csm_events',
  assignments: 'csm_assignments',
  notifications: 'csm_notifications',
  attendance: 'csm_attendance',
  marks: 'csm_marks',
  teachings: 'csm_teachings',
  sections: 'csm_sections',
  files: 'csm_files',
  messages: 'csm_messages',
  analytics: 'csm_analytics',
  timetable: 'csm_timetable' // Store weekly timetable
};

function uid(prefix='id') {
  return prefix + '_' + Math.random().toString(36).slice(2,9);
}

function nowIso() { return new Date().toISOString(); }
function todayDateInput(){ 
  const d=new Date(); 
  const mm = (d.getMonth()+1).toString().padStart(2,'0');
  const dd = d.getDate().toString().padStart(2,'0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// ===== NEW UTILITY FUNCTIONS =====

// Data validation
function validateEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

function validateRequired(value) {
  return value && value.trim().length > 0;
}

function showError(message) {
  alert('❌ Error: ' + message);
  console.error(message);
}

function showSuccess(message) {
  alert('✅ ' + message);
}

// Calculate attendance trends and predictions
function predictAttendanceTrend(studentId, targetPercent = 75) {
  const attendance = read(LS.attendance) || {};
  const rec = attendance[studentId] || [];
  const total = rec.length;
  const present = rec.filter(r => r.present).length;
  const percent = total === 0 ? 0 : (present / total) * 100;
  const needed = Math.max(0, Math.ceil(3 * total - 4 * present));
  
  // Predict future attendance (next 10 classes)
  const predictions = [];
  for (let i = 1; i <= 10; i++) {
    const futureTotal = total + i;
    const futurePresent = present + Math.ceil(i * 0.8); // Assume 80% attendance
    const futurePercent = futurePresent / futureTotal * 100;
    predictions.push({
      class: i,
      prediction: futurePercent,
      aboveThreshold: futurePercent >= targetPercent
    });
  }
  
  return {
    current: { total, present, percent: Number(percent.toFixed(1)), needed },
    predictions,
    trend: needed > 0 ? 'declining' : 'healthy'
  };
}

// Calculate marks trends
function calculateMarksTrends(studentId) {
  const marksAll = read(LS.marks) || {};
  const m = marksAll[studentId] || [];
  
  if (m.length === 0) {
    return {
      average: 0,
      trends: [],
      subjects: []
    };
  }
  
  // Group by subject
  const subjectMarks = {};
  m.forEach(mark => {
    if (!subjectMarks[mark.subject]) {
      subjectMarks[mark.subject] = [];
    }
    subjectMarks[mark.subject].push(mark.marks);
  });
  
  // Calculate averages and trends
  const trends = Object.entries(subjectMarks).map(([subject, marksArray]) => {
    const average = marksArray.reduce((a, b) => a + b, 0) / marksArray.length;
    const latest = marksArray[marksArray.length - 1];
    const trend = latest > average ? 'up' : latest < average ? 'down' : 'stable';
    
    return {
      subject,
      average: Number(average.toFixed(1)),
      latest,
      trend,
      count: marksArray.length
    };
  });
  
  const overallAverage = m.reduce((sum, mark) => sum + mark.marks, 0) / m.length;
  
  return {
    average: Number(overallAverage.toFixed(1)),
    trends,
    subjects: Object.keys(subjectMarks)
  };
}

// Handle file uploads for assignments
function handleFileUpload(fileInput, callback) {
  if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
    showError('No file selected');
    return;
  }
  
  const file = fileInput.files[0];
  const maxSize = 10 * 1024 * 1024; // 10MB
  
  if (file.size > maxSize) {
    showError('File size exceeds 10MB limit');
    return;
  }
  
  // Simulate file upload (in production, upload to Firebase Storage)
  const fileId = uid('file');
  const fileData = {
    id: fileId,
    name: file.name,
    size: file.size,
    type: file.type,
    uploadedAt: nowIso(),
    url: 'simulated://url/' + fileId,
    data: file // In production, this would be uploaded to cloud storage
  };
  
  const files = read(LS.files) || [];
  files.push(fileData);
  write(LS.files, files);
  
  if (callback) callback(fileData);
  return fileData;
}

// Subject-Faculty mapping
function assignSubjectToFaculty(facultyId, branch, semester, subject, classSection = null) {
  const teachings = read(LS.teachings) || {};
  if (!teachings[facultyId]) {
    teachings[facultyId] = [];
  }
  
  const newTeaching = {
    branch,
    semester,
    subject,
    classSection,
    assignedAt: nowIso()
  };
  
  // Check if already exists
  const exists = teachings[facultyId].some(t => 
    t.branch === branch && t.semester === semester && t.subject === subject && t.classSection === classSection
  );
  
  if (exists) {
    showError('Subject already assigned to this faculty for this branch/semester');
    return false;
  }
  
  teachings[facultyId].push(newTeaching);
  write(LS.teachings, teachings);
  return true;
}

function getFacultySubjects(facultyId) {
  const teachings = read(LS.teachings) || {};
  return teachings[facultyId] || [];
}

function getFacultyForSubject(branch, semester, subject) {
  const teachings = read(LS.teachings) || {};
  const users = read(LS.users) || [];
  
  for (const facultyId in teachings) {
    const subjects = teachings[facultyId];
    const match = subjects.find(s => 
      s.branch === branch && s.semester === semester && s.subject === subject
    );
    if (match) {
      return users.find(u => u.id === facultyId);
    }
  }
  return null;
}

/* ---------- STORAGE helpers ---------- */
function read(key){ const s = localStorage.getItem(key); return s?JSON.parse(s):null; }
function write(key,val){ localStorage.setItem(key, JSON.stringify(val)); }
function ensureInitialData(){
  if(!read(LS.users)){
    // create demo users (admin, faculty, student, parent)
    const studentId = uid('stu');
    const users = [
      { id: uid('u'), email: 'admin@example.com', password: 'admin', role: 'admin', name: 'Site Admin' },
      { id: uid('u'), email: 'faculty@example.com', password: 'faculty', role: 'faculty', name: 'Prof. Mehta' },
      { id: uid('u'), email: 'student@example.com', password: 'student', role: 'student', name: 'Ravi Kumar', linkedStudentId: studentId },
      { id: uid('u'), email: 'parent@example.com', password: 'parent', role: 'parent', name: 'Mrs. Rao', linkedStudentId: studentId }
    ];
    // ensure student user becomes a student record with same studentId
    const studentUser = users.find(u=>u.role==='student');
    studentUser.userId = studentUser.id;

    // students collection
    const students = {};
    students[studentId] = {
      id: studentId,
      name: 'Ravi Kumar',
      rollNo: 'CS101',
      branch: 'CSE',
      year: '2',
      transportAddress: '12, MG Rd',
      feeStructure: { tuition: 50000, transport: 5000 },
      parentIds: [ users.find(u=>u.role==='parent').id ],
      profilePicUrl: ''
    };

    const events = []; // list
    const assignments = []; // list
    const notifications = {}; // per userId: array
    const attendance = {}; // attendance[studentId] = [{date:'YYYY-MM-DD', present:true}]
    const marks = {}; // marks[studentId] = [{subject, marks, max, gradedBy, gradedAt}]
    write(LS.users, users);
    write(LS.students, students);
    write(LS.events, events);
    write(LS.assignments, assignments);
    write(LS.notifications, notifications);
    write(LS.attendance, attendance);
    write(LS.marks, marks);
  }
}

/* ---------- Auth (sessionStorage) ---------- */
function initApp(){
  ensureInitialData();
  // attach login handlers if on index page
  const loginForm = document.getElementById('loginForm');
  if(loginForm){
    loginForm.addEventListener('submit', (e)=>{
      e.preventDefault();
      login();
    });
    document.getElementById('demoBtn').onclick = ()=> {
      const role = document.getElementById('role').value;
      const users = read(LS.users) || [];
      const demo = users.find(u=>u.role===role);
      if(demo) {
        document.getElementById('email').value = demo.email;
        document.getElementById('password').value = demo.password;
      }
    };
  }
}

function login() {
  const email = document.getElementById('email').value.trim().toLowerCase();
  const password = document.getElementById('password').value;
  const role = document.getElementById('role').value;

  // Always load from localStorage, never reset it
  const users = JSON.parse(localStorage.getItem('csm_users'));

  if (!users || users.length === 0) {
    alert("⚠️ No users found in system. Try logging in as admin first.");
    return;
  }

  // Find user matching credentials
  const user = users.find(
    u => u.email.toLowerCase() === email &&
         u.password === password &&
         u.role === role
  );

  if (!user) {
    alert('❌ Invalid credentials! Please check your email, password, and role.');
    return;
  }

  // Save active user session
  sessionStorage.setItem('csm_currentUser', JSON.stringify(user));

  // Redirect by role
  switch (user.role) {
    case 'admin':
      location.href = 'admin.html';
      break;
    case 'faculty':
      location.href = 'faculty.html';
      break;
    case 'student':
      location.href = 'student.html';
      break;
    case 'parent':
      location.href = 'parent.html';
      break;
  }
}



function getCurrentUser(){
  const s = sessionStorage.getItem('csm_currentUser');
  return s ? JSON.parse(s) : null;
}
function logout(){
  sessionStorage.removeItem('csm_currentUser');
  location.href = 'index.html';
}
function ensureRoleRedirect(role){
  const user = getCurrentUser(); if(!user){ location.href='index.html'; return; }
  if(user.role !== role){ alert('Access denied for this role'); location.href='index.html';}
}

/* ---------- Enhanced Notification System ---------- */
function pushNotificationForUser(userId, title, body, type = 'info', priority = 'normal'){
  const notifs = read(LS.notifications) || {};
  if(!notifs[userId]) notifs[userId] = [];
  
  const notification = { 
    id: uid('n'), 
    title, 
    body, 
    type,
    priority,
    sentAt: nowIso(), 
    read: false 
  };
  
  notifs[userId].unshift(notification);
  write(LS.notifications, notifs);
  
  // Show browser notification if supported
  if (Notification.permission === 'granted') {
    new Notification(title, {
      body: body,
      icon: '/favicon.ico'
    });
  }
}

// Send custom notification from admin
window.sendCustomNotification = function() {
  const target = document.getElementById('notificationTarget').value;
  const title = document.getElementById('notificationTitle').value.trim();
  const message = document.getElementById('notificationMessage').value.trim();
  
  if (!title || !message) {
    showError('Please fill in title and message');
    return;
  }
  
  const users = read(LS.users) || [];
  const students = read(LS.students) || {};
  let targetUsers = [];
  
  switch(target) {
    case 'all':
      targetUsers = users.filter(u => u.role === 'student');
      break;
    case 'faculty':
      targetUsers = users.filter(u => u.role === 'faculty');
      break;
    case 'parents':
      targetUsers = users.filter(u => u.role === 'parent');
      break;
    default:
      if (target.startsWith('branch:')) {
        const branch = target.split(':')[1];
        const branchStudents = Object.values(students).filter(s => s.branch === branch);
        targetUsers = users.filter(u => 
          u.role === 'student' && 
          branchStudents.some(s => s.id === u.linkedStudentId)
        );
      }
  }
  
  let sentCount = 0;
  targetUsers.forEach(user => {
    pushNotificationForUser(user.id, title, message, 'admin', 'high');
    sentCount++;
  });
  
  showSuccess(`Notification sent to ${sentCount} users`);
  
  // Clear form
  document.getElementById('notificationTitle').value = '';
  document.getElementById('notificationMessage').value = '';
  
  // Refresh notification stats
  renderNotificationStats();
  renderRecentNotifications();
};

// Mark all notifications as read
window.markAllNotificationsAsRead = function() {
  const user = getCurrentUser();
  if (!user) return;
  
  const notifs = read(LS.notifications) || {};
  if (notifs[user.id]) {
    notifs[user.id].forEach(n => n.read = true);
    write(LS.notifications, notifs);
    
    // Refresh notifications display
    const containerId = user.role === 'student' ? 'studentNotifications' : 
                       user.role === 'faculty' ? 'facultyNotifications' : 'adminNotifs';
    renderNotifications(user.id, containerId);
  }
};

// Mark single notification as read
window.markNotificationAsRead = function(notificationId) {
  const user = getCurrentUser();
  if (!user) return;
  
  const notifs = read(LS.notifications) || {};
  if (notifs[user.id]) {
    const notification = notifs[user.id].find(n => n.id === notificationId);
    if (notification) {
      notification.read = true;
      write(LS.notifications, notifs);
      
      // Refresh notifications display
      const containerId = user.role === 'student' ? 'studentNotifications' : 
                         user.role === 'faculty' ? 'facultyNotifications' : 'adminNotifs';
      renderNotifications(user.id, containerId);
    }
  }
};

// Render notification statistics
function renderNotificationStats() {
  const container = document.getElementById('notificationStats');
  if (!container) return;
  
  const notifs = read(LS.notifications) || {};
  const users = read(LS.users) || [];
  
  let totalNotifications = 0;
  let unreadNotifications = 0;
  let notificationsByType = {};
  
  Object.values(notifs).forEach(userNotifs => {
    userNotifs.forEach(notif => {
      totalNotifications++;
      if (!notif.read) unreadNotifications++;
      
      const type = notif.type || 'info';
      notificationsByType[type] = (notificationsByType[type] || 0) + 1;
    });
  });
  
  container.innerHTML = `
    <div class="notification-stats-grid">
      <div class="stat-item">
        <div class="stat-label">Total Notifications</div>
        <div class="stat-value">${totalNotifications}</div>
      </div>
      <div class="stat-item">
        <div class="stat-label">Unread</div>
        <div class="stat-value">${unreadNotifications}</div>
      </div>
      <div class="stat-item">
        <div class="stat-label">Read Rate</div>
        <div class="stat-value">${totalNotifications > 0 ? ((totalNotifications - unreadNotifications) / totalNotifications * 100).toFixed(1) : 0}%</div>
      </div>
    </div>
    <div class="notification-types">
      <h4>By Type:</h4>
      ${Object.entries(notificationsByType).map(([type, count]) => `
        <div class="type-item">
          <span class="type-label">${type.charAt(0).toUpperCase() + type.slice(1)}</span>
          <span class="type-count">${count}</span>
        </div>
      `).join('')}
    </div>
  `;
}

// Render recent notifications
function renderRecentNotifications() {
  const container = document.getElementById('recentNotifications');
  if (!container) return;
  
  const notifs = read(LS.notifications) || {};
  const users = read(LS.users) || [];
  
  // Get all notifications from all users
  let allNotifications = [];
  Object.entries(notifs).forEach(([userId, userNotifs]) => {
    const user = users.find(u => u.id === userId);
    userNotifs.forEach(notif => {
      allNotifications.push({
        ...notif,
        userId,
        userName: user ? user.name : 'Unknown User'
      });
    });
  });
  
  // Sort by date (newest first) and take last 10
  allNotifications.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
  const recentNotifs = allNotifications.slice(0, 10);
  
  if (recentNotifs.length === 0) {
    container.innerHTML = '<div class="small-muted">No notifications sent yet.</div>';
    return;
  }
  
  container.innerHTML = recentNotifs.map(notif => `
    <div class="notification-item ${notif.read ? 'read' : 'unread'}">
      <div class="notification-content">
        <div class="notification-title">${notif.title}</div>
        <div class="notification-body">${notif.body}</div>
        <div class="notification-meta">
          <span class="notification-user">${notif.userName}</span>
          <span class="notification-time">${new Date(notif.sentAt).toLocaleString()}</span>
        </div>
      </div>
      <div class="notification-status">
        ${notif.read ? '✅ Read' : '🔔 Unread'}
      </div>
    </div>
  `).join('');
}

/* ---------- Attendance calculation ---------- */
/*
  Compute percent and "needed" using accurate algebra:
  want (P + x) / (N + x) >= 0.75
  => (P + x) >= 0.75*(N + x)
  => P + x >= 0.75N + 0.75x
  => x - 0.75x >= 0.75N - P
  => 0.25x >= 0.75N - P
  => x >= (0.75N - P) / 0.25 = 3N - 4P
*/
function computeAttendance(studentId){
  const attendance = read(LS.attendance) || {};
  const rec = attendance[studentId] || [];
  const total = rec.length;
  const present = rec.filter(r=>r.present).length;
  const percent = total === 0 ? 0 : (present / total) * 100;
  const needed = Math.max(0, Math.ceil(3 * total - 4 * present));
  return { total, present, percent: Number(percent.toFixed(1)), needed };
}

function runAttendanceChecksAndNotify(){
  const students = read(LS.students) || {};
  const users = read(LS.users) || [];
  const notifications = read(LS.notifications) || {};
  
  Object.values(students).forEach(s=>{
    const studentId = s.id;
    const { percent, needed, total, present } = computeAttendance(studentId);
    
    if(percent < 75 && total > 0){
      // Find student user
      const studentUser = users.find(u=>u.linkedStudentId === studentId || u.userId === s.userId || (u.role==='student' && u.email.includes(s.rollNo?.toLowerCase?.())));
      const userId = studentUser ? studentUser.id : null;
      
      if(userId){
        // Check if we already sent a notification recently (within last 7 days)
        const recentNotifications = notifications[userId] || [];
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const hasRecentAttendanceWarning = recentNotifications.some(n => 
          n.title === 'Attendance Warning' && 
          new Date(n.sentAt) > sevenDaysAgo
        );
        
        if (!hasRecentAttendanceWarning) {
          const urgency = percent < 50 ? 'URGENT' : percent < 65 ? 'HIGH' : 'MEDIUM';
          const body = `Your attendance is ${percent}% (${present}/${total} classes). You need to attend at least ${needed} more class(es) to reach the required 75% threshold.`;
          pushNotificationForUser(userId, `⚠️ ${urgency} - Attendance Warning`, body);
          
          // Also notify parents if linked
          const parentUsers = users.filter(u => u.role === 'parent' && u.linkedStudentId === studentId);
          parentUsers.forEach(parent => {
            pushNotificationForUser(parent.id, `📊 Your Child's Attendance Alert`, 
              `${s.name}'s attendance is ${percent}%. They need to attend ${needed} more classes to reach 75%.`);
          });
        }
      }
    }
  });
}

// ===== ANALYTICS DASHBOARD FUNCTIONS =====

function renderAdminAnalytics(){
  const students = read(LS.students) || {};
  const users = read(LS.users) || [];
  const events = read(LS.events) || [];
  const assignments = read(LS.assignments) || [];
  
  const totalStudents = Object.keys(students).length;
  const totalFaculty = users.filter(u => u.role === 'faculty').length;
  const totalEvents = events.length;
  const totalAssignments = assignments.length;
  
  const analyticsContainer = document.getElementById('adminAnalytics');
  if (!analyticsContainer) return;
  
  analyticsContainer.innerHTML = `
    <div class="analytics-grid">
      <div class="analytics-card">
        <div class="analytics-icon">👥</div>
        <div class="analytics-content">
          <h3>Total Students</h3>
          <p class="analytics-number">${totalStudents}</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">👨‍🏫</div>
        <div class="analytics-content">
          <h3>Total Faculty</h3>
          <p class="analytics-number">${totalFaculty}</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">📅</div>
        <div class="analytics-content">
          <h3>Events</h3>
          <p class="analytics-number">${totalEvents}</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">📝</div>
        <div class="analytics-content">
          <h3>Assignments</h3>
          <p class="analytics-number">${totalAssignments}</p>
        </div>
      </div>
    </div>
  `;
}

function renderFacultyAnalytics(){
  const user = getCurrentUser();
  const students = read(LS.students) || {};
  const assignments = read(LS.assignments) || [];
  const teachings = read(LS.teachings) || {};
  
  // Get what this faculty teaches
  const myTeachings = teachings[user.id] || [];
  
  // Count students assigned to this faculty based on teachings
  const myStudents = Object.values(students).filter(s => {
    return myTeachings.some(t => 
      t.branch === s.branch && 
      t.semester === s.semester &&
      (t.classSection === null || t.classSection === '' || t.classSection === s.section)
    );
  }).length;
  
  const myAssignments = assignments.filter(a => a.postedBy === user.id).length;
  const mySubjects = myTeachings.length;
  
  const analyticsContainer = document.getElementById('facultyAnalytics');
  if (!analyticsContainer) return;
  
  analyticsContainer.innerHTML = `
    <div class="analytics-grid">
      <div class="analytics-card">
        <div class="analytics-icon">👥</div>
        <div class="analytics-content">
          <h3>My Students</h3>
          <p class="analytics-number">${myStudents}</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">📝</div>
        <div class="analytics-content">
          <h3>My Assignments</h3>
          <p class="analytics-number">${myAssignments}</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">📚</div>
        <div class="analytics-content">
          <h3>Subjects Teaching</h3>
          <p class="analytics-number">${mySubjects}</p>
        </div>
      </div>
    </div>
  `;
}

function renderStudentAnalytics(){
  const user = getCurrentUser();
  const stuId = user.linkedStudentId;
  const assignments = read(LS.assignments) || [];
  const attendance = read(LS.attendance) || {};
  
  const myAssignments = assignments.length;
  const mySubmissions = assignments.filter(a => a.submissions && a.submissions[stuId]).length;
  const attendanceData = computeAttendance(stuId);
  
  const analyticsContainer = document.getElementById('studentAnalytics');
  if (!analyticsContainer) return;
  
  analyticsContainer.innerHTML = `
    <div class="analytics-grid">
      <div class="analytics-card">
        <div class="analytics-icon">📊</div>
        <div class="analytics-content">
          <h3>Attendance</h3>
          <p class="analytics-number">${attendanceData.percent}%</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">📝</div>
        <div class="analytics-content">
          <h3>Assignments</h3>
          <p class="analytics-number">${mySubmissions}/${myAssignments}</p>
        </div>
      </div>
      <div class="analytics-card">
        <div class="analytics-icon">🎯</div>
        <div class="analytics-content">
          <h3>Status</h3>
          <p class="analytics-number ${attendanceData.percent < 75 ? 'warn' : 'good'}">${attendanceData.percent < 75 ? '⚠️' : '✅'}</p>
        </div>
      </div>
    </div>
  `;
}

/* ---------- Admin UI ---------- */
function renderAdminDashboard(){
  const user = getCurrentUser();
  document.getElementById('adminName').innerText = user.name || user.email;
  renderStudentsListAdmin();
  renderEventsList();
  renderNotifications(user.id, 'adminNotifs');
  renderAdminAnalytics();
  renderNotificationStats();
  renderRecentNotifications();
  
  // create event target options also
  const targetSelects = document.querySelectorAll('#eventTarget');
  targetSelects.forEach(s=>{
    s.innerHTML = '<option value="all">All</option><option value="branch:CSE">Branch: CSE</option>';
  });

  document.getElementById('addStudentBtn')?.addEventListener('click', ()=> adminShowStudentForm());
  document.getElementById('eventForm')?.addEventListener('submit', (e)=>{
    e.preventDefault();
    const title = document.getElementById('eventTitle').value.trim();
    const desc = document.getElementById('eventDesc').value.trim();
    const target = document.getElementById('eventTarget').value;
    
    if (!validateRequired(title)) {
      showError('Event title is required');
      return;
    }
    
    createEvent(user.id, title, desc, target);
    document.getElementById('eventTitle').value='';document.getElementById('eventDesc').value='';
    renderEventsList();
    showSuccess('Event created and notifications sent.');
    renderAdminAnalytics();
  });
  
  // Load faculty dropdown for admin assignment
  loadFacultyDropdownForAdmin();
  
  // Also reload on page focus to ensure it's always up to date
  window.addEventListener('focus', () => {
    loadFacultyDropdownForAdmin();
  });
}

// Load faculty dropdown for admin assignment
function loadFacultyDropdownForAdmin() {
  const users = read(LS.users) || [];
  const facultyList = users.filter(u => u.role === 'faculty');
  const select = document.getElementById('adminFacultySelect');
  
  if (!select) return;
  
  select.innerHTML = '';
  
  if (facultyList.length === 0) {
    select.innerHTML = '<option value="">No faculty found</option>';
    return;
  }
  
  select.innerHTML = '<option value="">Select Faculty</option>';
  facultyList.forEach(f => {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = `${f.name} (${f.branch || 'N/A'}) - ${f.email}`;
    select.appendChild(opt);
  });
}

// Admin assigns subject to faculty
window.adminAssignSubjectToFaculty = function() {
  const facultyId = document.getElementById('adminFacultySelect').value;
  const branch = document.getElementById('adminTeachBranch').value.trim();
  const semester = document.getElementById('adminTeachSemester').value;
  const subject = document.getElementById('adminTeachSubject').value.trim();
  const classSection = document.getElementById('adminTeachClassSection').value;
  const resultDiv = document.getElementById('adminAssignmentResult');
  
  if (!facultyId) {
    showError('Please select a faculty');
    if (resultDiv) resultDiv.innerHTML = '<div style="color:red;">⚠️ Please select faculty</div>';
    return;
  }
  
  if (!validateRequired(branch) || !validateRequired(semester) || !validateRequired(subject)) {
    showError('Please fill all required fields');
    if (resultDiv) resultDiv.innerHTML = '<div style="color:red;">⚠️ Please fill all fields</div>';
    return;
  }
  
  // Get faculty info
  const users = read(LS.users) || [];
  const faculty = users.find(u => u.id === facultyId);
  
  if (!faculty) {
    showError('Faculty not found');
    return;
  }
  
  const success = assignSubjectToFaculty(facultyId, branch, semester, subject, classSection);
  
  if (success) {
    showSuccess(`Subject "${subject}" assigned to ${faculty.name}`);
    if (resultDiv) {
      resultDiv.innerHTML = `<div style="color:green;">✅ Subject "${subject}" assigned to ${faculty.name} (${branch}, Sem ${semester}${classSection ? ', Section ' + classSection : ', All Sections'})</div>`;
    }
    
    // Clear form
    document.getElementById('adminTeachBranch').value = '';
    document.getElementById('adminTeachSubject').value = '';
    document.getElementById('adminTeachClassSection').value = '';
  } else {
    if (resultDiv) {
      resultDiv.innerHTML = '<div style="color:red;">❌ Assignment failed. Subject may already be assigned.</div>';
    }
  }
};

function renderStudentsListAdmin(){
  const students = read(LS.students) || {};
  const container = document.getElementById('studentsList');
  container.innerHTML = '';
  Object.values(students).forEach(s=>{
    const div = document.createElement('div');
    div.className = 'list-item';
    div.innerHTML = `<div>
      <strong>${s.name}</strong><div class="small-muted">${s.rollNo} • ${s.branch}</div>
    </div>
    <div>
      <button class="btn small" data-id="${s.id}" onclick="adminEditStudent('${s.id}')">Edit</button>
      <button class="btn small alt" onclick="adminDeleteStudent('${s.id}')">Delete</button>
    </div>`;
    container.appendChild(div);
  });
}

window.adminEditStudent = function(studentId){
  const students = read(LS.students) || {};
  const s = students[studentId];
  if(!s) return;
  const editor = document.getElementById('studentEditor');
  editor.innerHTML = `
    <form id="editStudentForm">
      <label>Name <input id="editName" value="${s.name}" /></label>
      <label>Roll No <input id="editRoll" value="${s.rollNo}" /></label>
      <label>Branch <input id="editBranch" value="${s.branch}" /></label>
      <label>Transport Address <input id="editTransport" value="${s.transportAddress}" /></label>
      <label>Tuition Fee <input id="editTuition" type="number" value="${s.feeStructure?.tuition||0}" /></label>
      <label>Transport Fee <input id="editTransportFee" type="number" value="${s.feeStructure?.transport||0}" /></label>
      <button class="btn" type="submit">Save</button>
    </form>
  `;
  document.getElementById('editStudentForm').onsubmit = (e)=>{
    e.preventDefault();
    s.name = document.getElementById('editName').value;
    s.rollNo = document.getElementById('editRoll').value;
    s.branch = document.getElementById('editBranch').value;
    s.transportAddress = document.getElementById('editTransport').value;
    s.feeStructure = { tuition: Number(document.getElementById('editTuition').value), transport: Number(document.getElementById('editTransportFee').value) };
    const studentsAll = read(LS.students); studentsAll[studentId] = s; write(LS.students, studentsAll);
    renderStudentsListAdmin();
    alert('Saved');
  };
};

window.adminDeleteStudent = function(studentId){
  if(!confirm('Delete student?')) return;
  const students = read(LS.students) || {};
  delete students[studentId];
  write(LS.students, students);
  renderStudentsListAdmin();
};

/* Create add student form */
function adminShowStudentForm(){
  const editor = document.getElementById('studentEditor');
  editor.innerHTML = `
    <form id="addStudentForm">
      <label>Name <input id="addName" required /></label>
      <label>Roll No <input id="addRoll" required /></label>
      <label>Branch <input id="addBranch" required /></label>
      <label>Transport Address <input id="addTransport" /></label>
      <label>Tuition Fee <input id="addTuition" type="number" /></label>
      <button class="btn" type="submit">Create Student</button>
    </form>
  `;
  document.getElementById('addStudentForm').onsubmit = (e)=>{
    e.preventDefault();
    const id = uid('stu');
    const s = {
      id,
      name: document.getElementById('addName').value,
      rollNo: document.getElementById('addRoll').value,
      branch: document.getElementById('addBranch').value,
      transportAddress: document.getElementById('addTransport').value,
      feeStructure: { tuition: Number(document.getElementById('addTuition').value) || 0 },
      parentIds: []
    };
    const students = read(LS.students); students[id] = s; write(LS.students, students);
    // Also create a user for student (demo-simple)
    const users = read(LS.users) || [];
    const u = { id: uid('u'), email: `${s.rollNo?.toLowerCase?.()||'stu'}@example.com`, password: 'student', role:'student', name: s.name, linkedStudentId: id };
    users.push(u); write(LS.users, users);
    renderStudentsListAdmin();
    alert('Student and demo login created: ' + u.email + ' / student');
  };
}
function addFaculty() {
  const name = document.getElementById("facultyName").value.trim();
  const email = document.getElementById("facultyEmail").value.trim().toLowerCase();
  const pass = document.getElementById("facultyPassword").value.trim();
  const branch = document.getElementById("facultyBranch").value.trim();

  if (!name || !email || !pass || !branch) {
    alert("⚠️ Please fill in all fields!");
    return;
  }

  let users = JSON.parse(localStorage.getItem("csm_users")) || [];

  // check if faculty already exists
  if (users.some(u => u.email === email)) {
    alert("❌ Faculty with this email already exists!");
    return;
  }

  // ✅ create faculty record with proper structure
  const newFaculty = {
    id: uid('f'),
    name,
    email,
    password: pass,
    role: "faculty",
    branch,
    createdAt: nowIso()
  };

  users.push(newFaculty);
  localStorage.setItem("csm_users", JSON.stringify(users));

  alert(`✅ Faculty "${name}" added successfully! (Login: ${email})`);

  loadFacultyDropdown(); // reload the dropdown (for student form)
  loadFacultyDropdownForAdmin(); // reload the admin assignment dropdown

  // clear input fields
  ["facultyName", "facultyEmail", "facultyPassword", "facultyBranch"].forEach(id => 
    document.getElementById(id).value = ""
  );
}
// 🎓 Add Marks
function addMarks() {
  const studentId = document.getElementById("markStudent").value;
  const subject = document.getElementById("markSubject").value.trim();
  const marks = parseFloat(document.getElementById("markValue").value);
  const sem = document.getElementById("markSemester").value;
  const faculty = getCurrentUser();

  if (!studentId || !subject || isNaN(marks)) {
    alert("⚠️ Please fill all fields correctly!");
    return;
  }

  const allMarks = read(LS.marks) || {};
  if (!allMarks[studentId]) allMarks[studentId] = [];

  allMarks[studentId].push({
    subject,
    marks,
    semester: sem,
    faculty: faculty.email,
    date: nowIso()
  });

  write(LS.marks, allMarks);
  alert("✅ Marks saved successfully!");
}

// 🗓️ Faculty Attendance Function
function markAttendanceFaculty() {
  const studentId = document.getElementById("attendanceStudent").value;
  const date = document.getElementById("attendanceDate").value;
  const present = document.getElementById("attendancePresent").checked;
  const sem = document.getElementById("attendanceSemester").value;

  if (!studentId || !date) {
    alert("⚠️ Please select student and date!");
    return;
  }

  const attendance = read(LS.attendance) || {};
  if (!attendance[studentId]) attendance[studentId] = [];

  attendance[studentId].push({
    date,
    present,
    semester: sem
  });

  write(LS.attendance, attendance);
  alert("✅ Attendance saved!");
}

// 📂 Faculty Creates Assignments
function createAssignment() {
  const title = document.getElementById("assignTitle").value.trim();
  const desc = document.getElementById("assignDesc").value.trim();
  const due = document.getElementById("assignDue").value;
  const faculty = getCurrentUser();

  if (!title || !due) {
    alert("⚠️ Please enter a title and due date!");
    return;
  }

  const assignments = read(LS.assignments) || [];
  assignments.push({
    id: uid("a"),
    title,
    desc,
    due,
    uploadedBy: faculty.name,
    uploadedAt: nowIso(),
    submissions: {}
  });

  write(LS.assignments, assignments);
  alert("✅ Assignment uploaded!");
  renderFacultyAssignments();
}

// 📋 Display Faculty Assignments
function renderFacultyAssignments() {
  const list = read(LS.assignments) || [];
  const container = document.getElementById("facultyAssignments");
  if (!container) return;

  if (list.length === 0) {
    container.innerHTML = "<div class='small-muted'>No assignments uploaded yet.</div>";
    return;
  }

  container.innerHTML = list.map(a => `
    <div class="list-item">
      <div>
        <strong>${a.title}</strong> 
        <div class="small-muted">Due: ${a.due}</div>
        <div class="small-muted">${a.desc || ""}</div>
      </div>
      <div>By ${a.uploadedBy}</div>
    </div>
  `).join("");
}

function addStudent() {
  const name = document.getElementById("studentName").value.trim();
  const email = document.getElementById("studentEmail").value.trim().toLowerCase();
  const phone = document.getElementById("studentPhone").value.trim();
  const pass = document.getElementById("studentPassword").value.trim();
  const rollNo = document.getElementById("studentRollNo").value.trim();
  const year = document.getElementById("studentYear").value.trim();
  const sem = document.getElementById("studentSem").value.trim();
  const branch = document.getElementById("studentBranch").value.trim();
  const section = document.getElementById("studentSection").value.trim();
  // Faculty assignment is optional - check if element exists
  const facultySelect = document.getElementById("studentFacultySelect");
  const facultyEmail = facultySelect ? facultySelect.value : '';

  if (!name || !email || !pass || !rollNo || !year || !sem || !branch || !phone) {
    alert("⚠️ Please fill all required fields including phone number!");
    return;
  }

  let users = JSON.parse(localStorage.getItem("csm_users")) || [];
  let students = JSON.parse(localStorage.getItem("csm_students")) || {};

  // Check if student already exists
  if (users.some(u => u.email === email)) {
    alert("❌ Student with this email already exists!");
    return;
  }

  const studentId = uid('stu');

  // ✅ Create student user
  const newUser = {
    id: uid('u'),
    email,
    password: pass,
    role: "student",
    name,
    linkedStudentId: studentId,
    createdAt: nowIso()
  };

  // ✅ Create student record with section
  const newStudent = {
    id: studentId,
    name,
    email,
    phone: phone,
    rollNo,
    year,
    semester: sem,
    branch,
    section: section || 'N/A',
    faculty: facultyEmail || '', // Faculty is optional
    transportAddress: "",
    feeStructure: { tuition: 0, transport: 0 },
    parentIds: [],
    profilePicUrl: ""
  };

  users.push(newUser);
  students[studentId] = newStudent;

  localStorage.setItem("csm_users", JSON.stringify(users));
  localStorage.setItem("csm_students", JSON.stringify(students));

  alert(`✅ Student "${name}" added successfully!\nLogin: ${email}\nPassword: ${pass}`);
  
  // Reload faculty dropdown if it exists
  if (facultySelect) {
    loadFacultyDropdown();
  }

  // Clear fields
  ["studentName", "studentEmail", "studentPassword", "studentRollNo", "studentYear", "studentSem", "studentBranch"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
}
function renderStudentDashboard() {
  const user = getCurrentUser();
  const stuId = user.linkedStudentId;
  const students = read(LS.students) || {};
  const s = students[stuId];

  document.getElementById('studentName').innerText = s.name;
  
  // Display assigned faculty
  renderAssignedFaculty(stuId, s);
  
  renderStudentAttendance(stuId);
  renderStudentMarks(stuId);
  renderStudentAssignments(stuId);
}

// Display assigned faculty for a student
function renderAssignedFaculty(studentId, student) {
  const container = document.getElementById("assignedFacultyList");
  if (!container) return;
  
  const facultyEmail = student.faculty;
  if (!facultyEmail) {
    container.innerHTML = "<div class='small-muted'>No faculty assigned yet.</div>";
    return;
  }
  
  // Find faculty user
  const users = read(LS.users) || [];
  const faculty = users.find(u => u.email === facultyEmail && u.role === 'faculty');
  
  if (faculty) {
    container.innerHTML = `
      <div class="list-item">
        <div>
          <strong>${faculty.name}</strong>
          <div class="small-muted">${facultyEmail} • Branch: ${faculty.branch || 'N/A'}</div>
        </div>
      </div>
    `;
  } else {
    container.innerHTML = `<div class='small-muted'>Faculty (${facultyEmail}) not found.</div>`;
  }
}

// 📊 Show Marks
function renderStudentMarks(studentId) {
  const marksAll = read(LS.marks) || {};
  const m = marksAll[studentId] || [];
  const container = document.getElementById("studentMarks");

  if (m.length === 0) {
    container.innerHTML = "<div class='small-muted'>No marks yet.</div>";
    return;
  }

  const grouped = {};
  m.forEach(x => {
    if (!grouped[x.semester]) grouped[x.semester] = [];
    grouped[x.semester].push(x);
  });

  container.innerHTML = Object.entries(grouped)
    .map(([sem, arr]) => `
      <div class="card">
        <h3>Semester ${sem}</h3>
        ${arr.map(mm => `<div>${mm.subject}: ${mm.marks}/100 (${mm.faculty})</div>`).join('')}
      </div>
    `)
    .join("");
}

// 📘 Assignments for Students
function renderStudentAssignments(studentId) {
  const assignments = read(LS.assignments) || [];
  const container = document.getElementById("studentAssignments");
  const sel = document.getElementById("submitAssignSelect");

  if (assignments.length === 0) {
    container.innerHTML = "<div class='small-muted'>No assignments available.</div>";
    return;
  }

  container.innerHTML = assignments.map(a => {
    const sub = a.submissions?.[studentId];
    return `
      <div class="list-item">
        <div><strong>${a.title}</strong> — Due: ${a.due}</div>
        <div>${a.desc || ""}</div>
        <div>${sub ? `✅ Submitted (${sub.filename})` : "❌ Not submitted"}</div>
      </div>
    `;
  }).join("");

  sel.innerHTML = assignments.map(a => `<option value="${a.id}">${a.title}</option>`).join("");
}

// 📤 Student Uploads Assignment
function submitAssignmentFile() {
  const assignId = document.getElementById("submitAssignSelect").value;
  const filename = document.getElementById("submitFilename").value.trim();
  const user = getCurrentUser();
  const stuId = user.linkedStudentId;

  if (!assignId || !filename) {
    alert("⚠️ Please select assignment and enter a file name!");
    return;
  }

  const assignments = read(LS.assignments) || [];
  const a = assignments.find(x => x.id === assignId);
  if (!a) return;

  if (!a.submissions) a.submissions = {};
  a.submissions[stuId] = { filename, submittedAt: nowIso() };

  write(LS.assignments, assignments);
  alert("✅ File submitted successfully!");
  renderStudentAssignments(stuId);
}


// 🔍 Search Faculty (by name or email)
function searchFaculty() {
  const query = document.getElementById("searchFaculty").value.trim().toLowerCase();
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const facultyList = document.getElementById("facultyList");
  facultyList.innerHTML = "";

  const faculty = users.filter(u => u.role === "faculty");
  const filtered = faculty.filter(
    f =>
      f.name.toLowerCase().includes(query) ||
      f.email.toLowerCase().includes(query)
  );

  if (filtered.length === 0) {
    facultyList.innerHTML = `<div class="small-muted">Faculty not found</div>`;
    document.getElementById("facultyEditor").innerHTML = "";
    return;
  }

  filtered.forEach(f => {
    const div = document.createElement("div");
    div.className = "list-item";
    div.innerHTML = `
      <div>
        <strong>${f.name}</strong><div class="small-muted">${f.email} • ${f.branch}</div>
      </div>
      <div>
        <button class="btn small" onclick="editFaculty('${f.email}')">Edit</button>
        <button class="btn small alt" onclick="deleteFaculty('${f.email}')">Delete</button>
      </div>
    `;
    facultyList.appendChild(div);
  });
}
// 🔍 Search Student (by name or email)
function searchStudent() {
  const query = document.getElementById("searchStudent").value.trim().toLowerCase();
  const students = JSON.parse(localStorage.getItem("csm_students")) || {};
  const studentList = Object.values(students);
  const resultDiv = document.getElementById("searchResult");
  resultDiv.innerHTML = "";

  if (!query) {
    resultDiv.innerHTML = `<div class="small-muted">Please enter a student name or email to search.</div>`;
    return;
  }

  // Fetch user list to map emails to student
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const matched = studentList.filter(s => {
    const user = users.find(u => u.linkedStudentId === s.id);
    return (
      s.name.toLowerCase().includes(query) ||
      (user && user.email.toLowerCase().includes(query))
    );
  });

  if (matched.length === 0) {
    resultDiv.innerHTML = `<div class="small-muted">❌ Student not found</div>`;
    return;
  }

  matched.forEach(s => {
    const div = document.createElement("div");
    div.className = "list-item";
    div.innerHTML = `
      <div>
        <strong>${s.name}</strong>
        <div class="small-muted">${s.branch || "N/A"} • ${s.rollNo || "N/A"}</div>
      </div>
      <div>
        <button class="btn small" onclick="editStudent('${s.id}')">Edit</button>
        <button class="btn small alt" onclick="deleteStudent('${s.id}')">Delete</button>
      </div>
    `;
    resultDiv.appendChild(div);
  });
}
// 🔍 Search Events
// 🔍 Search Events (keeps create section intact)
function searchEvent() {
  const query = document.getElementById("searchEvent").value.trim().toLowerCase();
  const events = JSON.parse(localStorage.getItem("csm_events")) || [];
  const listDiv = document.getElementById("eventResults");
  listDiv.innerHTML = "";

  if (!query) {
    listDiv.innerHTML = `<div class="small-muted">Please enter a keyword to search.</div>`;
    return;
  }

  const matched = events.filter(e =>
    e.title.toLowerCase().includes(query) ||
    (e.desc && e.desc.toLowerCase().includes(query))
  );

  if (matched.length === 0) {
    listDiv.innerHTML = `<div class="small-muted">❌ No events found.</div>`;
    return;
  }

  matched.forEach(e => {
    const div = document.createElement("div");
    div.className = "list-item";
    div.innerHTML = `
      <div>
        <strong>${e.title}</strong>
        <div class="small-muted">${e.desc || "No description"}</div>
        <div class="small-muted">Target: ${e.target}</div>
      </div>
      <div>
        <button class="btn small" onclick="editEvent('${e.id}')">Edit</button>
        <button class="btn small alt" onclick="deleteEvent('${e.id}')">Delete</button>
      </div>
    `;
    listDiv.appendChild(div);
  });
}

// ✏️ Edit Event
function editEvent(eventId) {
  const events = JSON.parse(localStorage.getItem("csm_events")) || [];
  const e = events.find(ev => ev.id === eventId);
  if (!e) return alert("Event not found!");

  const editor = document.getElementById("eventEditor");
  editor.innerHTML = `
    <h3>Edit Event</h3>
    <form id="editEventForm">
      <label>Title <input id="editEventTitle" value="${e.title}" required></label>
      <label>Description <input id="editEventDesc" value="${e.desc || ""}"></label>
      <label>Target
        <select id="editEventTarget">
          <option value="all" ${e.target === "all" ? "selected" : ""}>All</option>
          <option value="branch:CSE" ${e.target === "branch:CSE" ? "selected" : ""}>Branch: CSE</option>
          <option value="branch:ECE" ${e.target === "branch:ECE" ? "selected" : ""}>Branch: ECE</option>
          <option value="branch:MECH" ${e.target === "branch:MECH" ? "selected" : ""}>Branch: MECH</option>
        </select>
      </label>
      <button class="btn" type="submit">Save</button>
    </form>
  `;

  document.getElementById("editEventForm").onsubmit = (ev) => {
    ev.preventDefault();

    e.title = document.getElementById("editEventTitle").value.trim();
    e.desc = document.getElementById("editEventDesc").value.trim();
    e.target = document.getElementById("editEventTarget").value;

    const updated = events.map(ev => ev.id === eventId ? e : ev);
    localStorage.setItem("csm_events", JSON.stringify(updated));

    alert("✅ Event updated successfully!");
    document.getElementById("eventEditor").innerHTML = "";
    searchEvent(); // refresh list
  };
}

// 🗑️ Delete Event
function deleteEvent(eventId) {
  if (!confirm("Are you sure you want to delete this event?")) return;

  let events = JSON.parse(localStorage.getItem("csm_events")) || [];
  events = events.filter(ev => ev.id !== eventId);
  localStorage.setItem("csm_events", JSON.stringify(events));

  alert("🗑️ Event deleted successfully!");
  document.getElementById("eventEditor").innerHTML = "";
  searchEvent();
}


// ✏️ Edit student details
function editStudent(studentId) {
  const students = JSON.parse(localStorage.getItem("csm_students")) || {};
  const s = students[studentId];
  if (!s) return alert("Student not found!");

  const editor = document.getElementById("searchResult");
  editor.innerHTML = `
    <h3>Edit Student: ${s.name}</h3>
    <form id="editStudentForm">
      <label>Name <input id="editStuName" value="${s.name}" required></label>
      <label>Email <input id="editStuEmail" type="email" value="${s.email || ""}" required></label>
      <label>Phone <input id="editStuPhone" type="tel" value="${s.phone || ""}" required></label>
      <label>Roll Number <input id="editStuRoll" value="${s.rollNo || ""}" required></label>
      <label>Year <input id="editStuYear" type="number" min="1" max="4" value="${s.year || ""}" required></label>
      <label>Semester <input id="editStuSem" type="number" min="1" max="8" value="${s.semester || ""}" required></label>
      <label>Branch <input id="editStuBranch" value="${s.branch || ""}" required></label>
      <label>Section 
        <select id="editStuSection">
          <option value="A" ${s.section === 'A' ? 'selected' : ''}>Section A</option>
          <option value="B" ${s.section === 'B' ? 'selected' : ''}>Section B</option>
          <option value="C" ${s.section === 'C' ? 'selected' : ''}>Section C</option>
          <option value="D" ${s.section === 'D' ? 'selected' : ''}>Section D</option>
          <option value="E" ${s.section === 'E' ? 'selected' : ''}>Section E</option>
          <option value="F" ${s.section === 'F' ? 'selected' : ''}>Section F</option>
          <option value="G" ${s.section === 'G' ? 'selected' : ''}>Section G</option>
          <option value="H" ${s.section === 'H' ? 'selected' : ''}>Section H</option>
          <option value="" ${!s.section ? 'selected' : ''}>No Section</option>
        </select>
      </label>
      <label>Transport Address <input id="editStuTransport" value="${s.transportAddress || ""}"></label>
      <label>Tuition Fee <input id="editStuTuition" type="number" value="${s.feeStructure?.tuition || 0}"></label>
      <label>Transport Fee <input id="editStuTransFee" type="number" value="${s.feeStructure?.transport || 0}"></label>
      <button class="btn" type="submit">Save</button>
    </form>
  `;

  document.getElementById("editStudentForm").onsubmit = (e) => {
    e.preventDefault();

    s.name = document.getElementById("editStuName").value.trim();
    s.email = document.getElementById("editStuEmail").value.trim();
    s.phone = document.getElementById("editStuPhone").value.trim();
    s.rollNo = document.getElementById("editStuRoll").value.trim();
    s.year = document.getElementById("editStuYear").value.trim();
    s.semester = document.getElementById("editStuSem").value.trim();
    s.branch = document.getElementById("editStuBranch").value.trim();
    s.section = document.getElementById("editStuSection").value.trim();
    s.transportAddress = document.getElementById("editStuTransport").value.trim();
    s.feeStructure = {
      tuition: Number(document.getElementById("editStuTuition").value),
      transport: Number(document.getElementById("editStuTransFee").value)
    };

    students[studentId] = s;
    localStorage.setItem("csm_students", JSON.stringify(students));
    
    // Also update the linked user if exists
    const users = JSON.parse(localStorage.getItem("csm_users")) || [];
    const userIndex = users.findIndex(u => u.linkedStudentId === studentId);
    if (userIndex !== -1) {
      users[userIndex].name = s.name;
      users[userIndex].email = s.email;
      localStorage.setItem("csm_users", JSON.stringify(users));
    }
    
    alert("✅ Student details updated successfully!");
    searchStudent(); // refresh list
  };
}
// 🎉 Create Event from Admin Panel
window.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("createEventBtn");
  if (!btn) return;

  btn.onclick = () => {
    const title = document.getElementById("eventTitle").value.trim();
    const desc = document.getElementById("eventDesc").value.trim();
    const target = document.getElementById("eventTarget").value;
    const user = getCurrentUser();

    if (!title) {
      alert("⚠️ Please enter an event title!");
      return;
    }

    createEvent(user.id, title, desc, target);

    document.getElementById("eventTitle").value = "";
    document.getElementById("eventDesc").value = "";

    renderEventsList();
    alert("✅ Event created successfully!");
  };
});

// ❌ Delete student
function deleteStudent(studentId) {
  if (!confirm("Are you sure you want to delete this student?")) return;

  const students = JSON.parse(localStorage.getItem("csm_students")) || {};
  delete students[studentId];
  localStorage.setItem("csm_students", JSON.stringify(students));

  // Also remove linked user if exists
  let users = JSON.parse(localStorage.getItem("csm_users")) || [];
  users = users.filter(u => u.linkedStudentId !== studentId);
  localStorage.setItem("csm_users", JSON.stringify(users));

  alert("🗑️ Student deleted successfully!");
  searchStudent();
}

// ✏️ Edit Faculty Details
function editFaculty(email) {
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const f = users.find(u => u.email === email && u.role === "faculty");
  if (!f) return alert("Faculty not found");

  const editor = document.getElementById("facultyEditor");
  editor.innerHTML = `
    <h3>Edit Faculty: ${f.name}</h3>
    <form id="editFacultyForm">
      <label>Name <input id="editFacultyName" value="${f.name}" required></label><br>
      <label>Email <input id="editFacultyEmail" value="${f.email}" required></label><br>
      <label>Password <input id="editFacultyPass" value="${f.password}" required></label><br>
      <label>Branch <input id="editFacultyBranch" value="${f.branch}" required></label><br>
      <button class="btn" type="submit">Save</button>
    </form>
  `;

  document.getElementById("editFacultyForm").onsubmit = e => {
    e.preventDefault();

    f.name = document.getElementById("editFacultyName").value.trim();
    f.email = document.getElementById("editFacultyEmail").value.trim().toLowerCase();
    f.password = document.getElementById("editFacultyPass").value.trim();
    f.branch = document.getElementById("editFacultyBranch").value.trim();

    // Update record
    const updatedUsers = users.map(u => (u.email === email ? f : u));
    localStorage.setItem("csm_users", JSON.stringify(updatedUsers));
    alert("✅ Faculty details updated successfully!");

    // Reload dropdowns
    loadFacultyDropdown();
    loadFacultyDropdownForAdmin();

    document.getElementById("facultyEditor").innerHTML = "";
    searchFaculty(); // refresh list
  };
}

// ❌ Delete Faculty
function deleteFaculty(email) {
  if (!confirm("Are you sure you want to delete this faculty?")) return;

  let users = JSON.parse(localStorage.getItem("csm_users")) || [];
  users = users.filter(u => !(u.email === email && u.role === "faculty"));
  localStorage.setItem("csm_users", JSON.stringify(users));

  alert("🗑️ Faculty deleted successfully!");
  document.getElementById("facultyEditor").innerHTML = "";
  
  // Reload dropdowns
  loadFacultyDropdown();
  loadFacultyDropdownForAdmin();
  
  searchFaculty();
}

function createEvent(creatorId, title, desc, target='all'){
  const events = read(LS.events) || [];
  const ev = { id: uid('ev'), title, desc, postedBy: creatorId, date: nowIso(), target };
  events.unshift(ev);
  write(LS.events, events);

  // notify students based on target (simple: all or branch)
  const students = read(LS.students) || {};
  const users = read(LS.users) || [];
  Object.values(students).forEach(s=>{
    if(target === 'all' || target === `branch:${s.branch}`){
      // find student user
      const stuUser = users.find(u => u.linkedStudentId === s.id);
      if(stuUser) pushNotificationForUser(stuUser.id, 'New Event', `${title} — ${desc}`);
    }
  });
}

/* render events */
function renderEventsList(){
  const events = read(LS.events) || [];
  const container = document.getElementById('eventsList');
  if(!container) return;
  container.innerHTML = events.map(e=>`<div class="list-item"><div><strong>${e.title}</strong><div class="small-muted">${e.desc || ''}</div></div><div class="small-muted">${new Date(e.date).toLocaleString()}</div></div>`).join('');
}

/* ---------- Faculty UI ---------- */
// Display students assigned to this faculty
function renderFacultyStudentsList() {
  const user = getCurrentUser();
  const branch = document.getElementById("viewBranch").value.trim();
  const semester = document.getElementById("viewSemester").value;
  const container = document.getElementById("facultyStudentsList");
  
  if (!container) return;
  
  const students = read(LS.students) || {};
  const teachings = read(LS.teachings) || {};
  
  // Get what this faculty teaches
  const myTeachings = teachings[user.id] || [];
  
  // Filter students based on what the faculty teaches
  let assignedStudents = [];
  
  if (myTeachings.length === 0) {
    container.innerHTML = "<div class='small-muted'>You have no teaching assignments. Please ask admin to assign subjects to you.</div>";
    return;
  }
  
  // If branch and semester are provided, filter more precisely
  if (branch && semester) {
    // Find teaching assignments matching the branch and semester
    const matchingTeachings = myTeachings.filter(t => 
      t.branch === branch && t.semester === semester
    );
    
    // For each teaching assignment, find students matching branch, semester, and section
    matchingTeachings.forEach(teaching => {
      Object.values(students).forEach(s => {
        if (s.branch === teaching.branch && 
            s.semester === teaching.semester &&
            (teaching.classSection === null || teaching.classSection === '' || s.section === teaching.classSection)) {
          // Avoid duplicates
          if (!assignedStudents.find(existing => existing.id === s.id)) {
            assignedStudents.push(s);
          }
        }
      });
    });
  } else {
    // No specific filters - show all students matching any of the faculty's teaching assignments
    Object.values(students).forEach(s => {
      const hasTeaching = myTeachings.some(t => 
        t.branch === s.branch && 
        t.semester === s.semester &&
        (t.classSection === null || t.classSection === '' || t.classSection === s.section)
      );
      
      if (hasTeaching) {
        assignedStudents.push(s);
      }
    });
  }
  
  if (assignedStudents.length === 0) {
    container.innerHTML = "<div class='small-muted'>No students found for the selected filters.</div>";
    return;
  }
  
  container.innerHTML = assignedStudents.map(s => `
    <div class="list-item">
      <div>
        <strong>${s.name}</strong>
        <div class="small-muted">${s.rollNo} • ${s.branch} • Year ${s.year} • Sem ${s.semester}</div>
        <div class="small-muted" style="color: #4a90e2;">📚 Section ${s.section || 'N/A'}</div>
      </div>
    </div>
  `).join('');
}

function renderFacultyDashboard(){
  const user = getCurrentUser();
  document.getElementById('facultyName').innerText = user.name || user.email;
  populateStudentSelects(['attendanceStudent','markStudent']);
  document.getElementById('attendanceDate').value = todayDateInput();
  renderFacultyAnalytics();
  renderMyTeachings(user.id);
  populateAssignmentSelect();
  populateAttendanceSubjectSelect();
  renderNotifications(user.id, 'facultyNotifications');
  
  // The addMarks function is already defined and working
  // The createAssignmentFaculty function is already defined and working
  // The markAttendanceFaculty function is already defined and working
}

// Show faculty's teaching assignments
function renderMyTeachings(facultyId) {
  const teachings = read(LS.teachings) || {};
  const mySubjects = teachings[facultyId] || [];
  const container = document.getElementById('myTeachings');
  
  if (!container) return;
  
  if (mySubjects.length === 0) {
    container.innerHTML = '<div class="small-muted">No subjects assigned yet. Use the form above to assign subjects.</div>';
    return;
  }
  
  // Group by subject to show all sections for each subject
  const groupedBySubject = {};
  mySubjects.forEach(subj => {
    const key = `${subj.subject}_${subj.branch}_${subj.semester}`;
    if (!groupedBySubject[key]) {
      groupedBySubject[key] = [];
    }
    groupedBySubject[key].push(subj);
  });
  
  container.innerHTML = `
    <h4>Your Teaching Assignments:</h4>
    <div class="list-container">
      ${Object.values(groupedBySubject).map(group => {
        const subj = group[0];
        const sections = group.map(g => g.classSection || 'All').join(', ');
        return `
          <div class="list-item">
            <div>
              <strong>${subj.subject}</strong>
              <div class="small-muted">${subj.branch} • Semester ${subj.semester}</div>
              <div class="small-muted" style="color: #4a90e2; font-weight: 600;">📚 Sections: ${sections}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// Function to assign teaching (from faculty.html)
window.assignTeaching = function() {
  const user = getCurrentUser();
  const branch = document.getElementById('teachBranch').value.trim();
  const semester = document.getElementById('teachSemester').value;
  const subject = document.getElementById('teachSubject').value.trim();
  const classSection = document.getElementById('teachClassSection')?.value.trim();
  
  if (!validateRequired(branch) || !validateRequired(semester) || !validateRequired(subject)) {
    showError('Please fill all required fields');
    return;
  }
  
  const success = assignSubjectToFaculty(user.id, branch, semester, subject, classSection);
  if (success) {
    showSuccess('Subject assigned successfully');
    renderMyTeachings(user.id);
    renderFacultyAnalytics();
    
    // Refresh student dropdowns since new assignments may have new students
    populateStudentSelects(['attendanceStudent','markStudent']);
    
    document.getElementById('teachBranch').value = '';
    document.getElementById('teachSubject').value = '';
  }
};

// Populate assignment select dropdown for faculty
function populateAssignmentSelect() {
  const assignments = read(LS.assignments) || [];
  const user = getCurrentUser();
  const select = document.getElementById('assignmentSelect');
  
  if (!select) return;
  
  // Filter assignments created by this faculty
  const myAssignments = assignments.filter(a => a.postedBy === user.id);
  
  select.innerHTML = '';
  
  if (myAssignments.length === 0) {
    select.innerHTML = '<option value="">No assignments created yet</option>';
    return;
  }
  
  select.innerHTML = '<option value="">Select Assignment</option>';
  myAssignments.forEach(a => {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.title} (Due: ${a.due || 'No due date'})`;
    select.appendChild(opt);
  });
}

// Render assignment submissions for faculty
window.renderAssignmentSubmissions = function() {
  const assignmentId = document.getElementById('assignmentSelect').value;
  const container = document.getElementById('assignmentSubmissions');
  
  if (!assignmentId) {
    container.innerHTML = '<div class="small-muted">Please select an assignment</div>';
    return;
  }
  
  const assignments = read(LS.assignments) || [];
  const assignment = assignments.find(a => a.id === assignmentId);
  
  if (!assignment) {
    container.innerHTML = '<div class="small-muted">Assignment not found</div>';
    return;
  }
  
  const students = read(LS.students) || {};
  const user = getCurrentUser();
  const teachings = read(LS.teachings) || {};
  const myTeachings = teachings[user.id] || [];
  
  // Get students assigned to this faculty
  const assignedStudents = Object.values(students).filter(s => {
    return myTeachings.some(t => 
      t.branch === s.branch && 
      t.semester === s.semester &&
      (t.classSection === null || t.classSection === '' || t.classSection === s.section)
    );
  });
  
  const submissions = assignment.submissions || {};
  
  container.innerHTML = `
    <h4>Assignment: ${assignment.title}</h4>
    <div class="submission-summary">
      <div class="stat-box">
        <span class="stat-label">Total Students</span>
        <span class="stat-value">${assignedStudents.length}</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">Submitted</span>
        <span class="stat-value">${Object.keys(submissions).length}</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">Not Submitted</span>
        <span class="stat-value">${assignedStudents.length - Object.keys(submissions).length}</span>
      </div>
    </div>
    <div class="submission-details">
      <h5>Submitted Students:</h5>
      <div class="submitted-list">
        ${assignedStudents.filter(s => submissions[s.id]).map(s => {
          const submission = submissions[s.id];
          return `
            <div class="list-item">
              <div>
                <strong>${s.name}</strong>
                <div class="small-muted">${s.rollNo} • Section ${s.section || 'N/A'}</div>
                <div class="small-muted">File: ${submission.filename}</div>
                <div class="small-muted">Submitted: ${new Date(submission.submittedAt).toLocaleString()}</div>
              </div>
              <div class="status-badge submitted">✅ Submitted</div>
            </div>
          `;
        }).join('')}
      </div>
      
      <h5>Not Submitted Students:</h5>
      <div class="not-submitted-list">
        ${assignedStudents.filter(s => !submissions[s.id]).map(s => `
          <div class="list-item">
            <div>
              <strong>${s.name}</strong>
              <div class="small-muted">${s.rollNo} • Section ${s.section || 'N/A'}</div>
            </div>
            <div class="status-badge not-submitted">❌ Not Submitted</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
};

// Populate attendance subject select dropdown for faculty
function populateAttendanceSubjectSelect() {
  const user = getCurrentUser();
  const teachings = read(LS.teachings) || {};
  const myTeachings = teachings[user.id] || [];
  const select = document.getElementById('attendanceSubjectSelect');
  
  if (!select) return;
  
  select.innerHTML = '';
  
  if (myTeachings.length === 0) {
    select.innerHTML = '<option value="">No subjects assigned yet</option>';
    return;
  }
  
  select.innerHTML = '<option value="">Select Subject</option>';
  
  // Group teachings by subject to avoid duplicates
  const uniqueSubjects = {};
  myTeachings.forEach(teaching => {
    const key = `${teaching.subject}_${teaching.branch}_${teaching.semester}`;
    if (!uniqueSubjects[key]) {
      uniqueSubjects[key] = teaching;
    }
  });
  
  Object.values(uniqueSubjects).forEach(teaching => {
    const opt = document.createElement('option');
    opt.value = `${teaching.subject}_${teaching.branch}_${teaching.semester}`;
    opt.textContent = `${teaching.subject} (${teaching.branch}, Sem ${teaching.semester})`;
    select.appendChild(opt);
  });
}

// Render student attendance overview for faculty
window.renderStudentAttendanceOverview = function() {
  const subjectKey = document.getElementById('attendanceSubjectSelect').value;
  const container = document.getElementById('studentAttendanceOverview');
  
  if (!subjectKey) {
    container.innerHTML = '<div class="small-muted">Please select a subject</div>';
    return;
  }
  
  const [subject, branch, semester] = subjectKey.split('_');
  const students = read(LS.students) || {};
  const user = getCurrentUser();
  const teachings = read(LS.teachings) || {};
  const myTeachings = teachings[user.id] || [];
  
  // Get students for this specific subject
  const subjectStudents = Object.values(students).filter(s => {
    return s.branch === branch && s.semester === semester &&
           myTeachings.some(t => 
             t.branch === branch && 
             t.semester === semester && 
             t.subject === subject &&
             (t.classSection === null || t.classSection === '' || t.classSection === s.section)
           );
  });
  
  if (subjectStudents.length === 0) {
    container.innerHTML = '<div class="small-muted">No students found for this subject</div>';
    return;
  }
  
  // Calculate attendance for each student
  const attendanceData = subjectStudents.map(s => {
    const { total, present, percent, needed } = computeAttendance(s.id);
    return {
      student: s,
      total,
      present,
      percent,
      needed
    };
  });
  
  // Calculate overall statistics
  const totalStudents = subjectStudents.length;
  const studentsAbove75 = attendanceData.filter(d => d.percent >= 75).length;
  const studentsBelow75 = totalStudents - studentsAbove75;
  const averageAttendance = attendanceData.reduce((sum, d) => sum + d.percent, 0) / totalStudents;
  
  container.innerHTML = `
    <h4>Subject: ${subject} (${branch}, Sem ${semester})</h4>
    <div class="submission-summary">
      <div class="stat-box">
        <span class="stat-label">Total Students</span>
        <span class="stat-value">${totalStudents}</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">Above 75%</span>
        <span class="stat-value">${studentsAbove75}</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">Below 75%</span>
        <span class="stat-value">${studentsBelow75}</span>
      </div>
      <div class="stat-box">
        <span class="stat-label">Average</span>
        <span class="stat-value">${averageAttendance.toFixed(1)}%</span>
      </div>
    </div>
    
    <div class="attendance-details">
      <h5>Student Attendance Details:</h5>
      <div class="attendance-list">
        ${attendanceData.map(data => `
          <div class="list-item">
            <div>
              <strong>${data.student.name}</strong>
              <div class="small-muted">${data.student.rollNo} • Section ${data.student.section || 'N/A'}</div>
              <div class="small-muted">Present: ${data.present}/${data.total}</div>
            </div>
            <div class="attendance-status">
              <div class="attendance-percent ${data.percent < 75 ? 'warn' : 'good'}">
                ${data.percent}%
              </div>
              ${data.percent < 75 ? `<div class="small-muted">Need ${data.needed} more classes</div>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
};

function populateStudentSelects(ids=[]){
  const students = read(LS.students) || {};
  const user = getCurrentUser();
  
  // For faculty, only show students assigned to them via teachings
  let filteredStudents = Object.values(students);
  if (user && user.role === 'faculty') {
    const teachings = read(LS.teachings) || {};
    const myTeachings = teachings[user.id] || [];
    
    // Filter students based on what the faculty teaches
    filteredStudents = Object.values(students).filter(s => {
      return myTeachings.some(t => 
        t.branch === s.branch && 
        t.semester === s.semester &&
        (t.classSection === null || t.classSection === '' || t.classSection === s.section)
      );
    });
  }
  
  ids.forEach(id=>{
    const sel = document.getElementById(id);
    if(!sel) return;
    sel.innerHTML = filteredStudents.map(s=>`<option value="${s.id}">${s.name} (${s.rollNo})</option>`).join('');
  });
}

function markAttendance(studentId, date, present){
  const attendance = read(LS.attendance) || {};
  if(!attendance[studentId]) attendance[studentId] = [];
  // replace if same date
  attendance[studentId] = attendance[studentId].filter(r=>r.date !== date);
  attendance[studentId].push({ date, present: !!present });
  write(LS.attendance, attendance);
  // immediate check for that student
  const { percent, needed } = computeAttendance(studentId);
  const users = read(LS.users) || [];
  const user = users.find(u=>u.linkedStudentId === studentId);
  if(percent < 75 && user) pushNotificationForUser(user.id, 'Attendance Warning', `Your attendance is ${percent}%. Attend ${needed} more classes to reach 75%.`);
}

function saveMark(studentId, subject, marks, gradedBy){
  const marksAll = read(LS.marks) || {};
  if(!marksAll[studentId]) marksAll[studentId] = [];
  marksAll[studentId].push({ subject, marks, max:100, gradedBy, gradedAt: nowIso() });
  write(LS.marks, marksAll);
}

/* Assignments */
function createAssignment(postedBy, title, desc, due){
  const assignments = read(LS.assignments) || [];
  assignments.unshift({ id: uid('a'), title, desc, due, postedBy, createdAt: nowIso(), submissions: {} });
  write(LS.assignments, assignments);
}

// Faculty creates assignment function
window.createAssignmentFaculty = function() {
  const title = document.getElementById('assignTitle').value.trim();
  const desc = document.getElementById('assignDesc').value.trim();
  const due = document.getElementById('assignDue').value;
  const semester = document.getElementById('assignSemester').value;
  const subject = document.getElementById('assignSubject').value.trim();
  const classSection = document.getElementById('assignClassSection').value;
  const user = getCurrentUser();

  if (!title || !due || !subject) {
    showError('Please enter title, subject, and due date!');
    return;
  }

  const assignments = read(LS.assignments) || [];
  const assignment = {
    id: uid('a'),
    title,
    desc,
    due,
    semester,
    subject,
    classSection: classSection || null,
    postedBy: user.id,
    postedByName: user.name,
    createdAt: nowIso(),
    submissions: {}
  };
  
  assignments.unshift(assignment);
  write(LS.assignments, assignments);
  
  // Auto-notify students
  notifyStudentsAboutAssignment(assignment);
  
  showSuccess('Assignment created successfully and students have been notified!');
  
  // Clear form
  document.getElementById('assignTitle').value = '';
  document.getElementById('assignDesc').value = '';
  document.getElementById('assignSubject').value = '';
  document.getElementById('assignDue').value = '';
  document.getElementById('assignClassSection').value = '';
  
  // Refresh assignment dropdown
  populateAssignmentSelect();
};

// Function to notify students about new assignment
function notifyStudentsAboutAssignment(assignment) {
  const students = read(LS.students) || {};
  const users = read(LS.users) || [];
  const teachings = read(LS.teachings) || {};
  const user = getCurrentUser();
  const myTeachings = teachings[user.id] || [];
  
  // Find students who should receive this assignment
  const targetStudents = Object.values(students).filter(s => {
    // Check if student matches the assignment criteria
    const matchesSemester = s.semester === assignment.semester;
    const matchesSubject = myTeachings.some(t => 
      t.branch === s.branch && 
      t.semester === assignment.semester && 
      t.subject === assignment.subject
    );
    const matchesSection = !assignment.classSection || assignment.classSection === '' || s.section === assignment.classSection;
    
    return matchesSemester && matchesSubject && matchesSection;
  });
  
  // Send notifications to matching students
  targetStudents.forEach(student => {
    const studentUser = users.find(u => u.linkedStudentId === student.id);
    if (studentUser) {
      const sectionText = assignment.classSection ? ` for Section ${assignment.classSection}` : '';
      const notificationTitle = '📝 New Assignment Posted';
      const notificationBody = `${assignment.title}${sectionText}\nSubject: ${assignment.subject}\nDue Date: ${assignment.due}\n${assignment.desc ? `Description: ${assignment.desc}` : ''}`;
      
      pushNotificationForUser(studentUser.id, notificationTitle, notificationBody);
      
      // Also notify parents
      const parentUsers = users.filter(u => u.role === 'parent' && u.linkedStudentId === student.id);
      parentUsers.forEach(parent => {
        pushNotificationForUser(parent.id, '📚 Assignment Alert for Your Child', 
          `${student.name} has a new assignment: ${assignment.title}${sectionText} - Due: ${assignment.due}`);
      });
    }
  });
  
  // Notify faculty about assignment creation
  const facultyUsers = users.filter(u => u.role === 'faculty');
  facultyUsers.forEach(faculty => {
    if (faculty.id !== user.id) {
      pushNotificationForUser(faculty.id, '📋 Assignment Created', 
        `${user.name} created assignment "${assignment.title}" for ${assignment.subject}`);
    }
  });
}
function renderFacultyAssignments(){
  const list = read(LS.assignments) || [];
  const container = document.getElementById('eventsList');
  // reuse eventsList area to show assignments summary if no events element
  const out = list.map(a=>`<div class="list-item"><div><strong>${a.title}</strong><div class="small-muted">Due: ${a.due || '—'}</div></div><div>${a.createdAt?new Date(a.createdAt).toLocaleString():''}</div></div>`).join('');
  if(container) container.innerHTML = out;
}

/* ---------- Student UI ---------- */
function renderStudentDashboard(){
  const user = getCurrentUser();
  document.getElementById('studentName').innerText = user.name || user.email;
  document.getElementById('studentWelcomeName').innerText = user.name || user.email;
  const stuId = user.linkedStudentId;
  const students = read(LS.students) || {};
  const s = students[stuId];
  document.getElementById('studentProfileDetails').innerHTML = `<div><strong>${s.name}</strong><div class="small-muted">${s.rollNo} • ${s.branch} • Year ${s.year} • Sem ${s.semester || 'N/A'}</div><div class="small-muted" style="color: #4a90e2;">📚 Section ${s.section || 'N/A'}</div><div class="small-muted">Transport: ${s.transportAddress || 'N/A'}</div></div>`;
  
  renderStudentAnalytics();
  renderStudentAttendanceChart(stuId);
  renderStudentAttendance(stuId);
  renderStudentAttendanceTable(stuId);
  renderStudentMarks(stuId);
  renderStudentAssignments(stuId);
  renderNotifications(user.id, 'studentNotifications');

  // submission form
  document.getElementById('submitAssignmentForm')?.addEventListener('submit', (e)=>{
    e.preventDefault();
    const assignId = document.getElementById('submitAssignSelect').value;
    const filename = document.getElementById('submitFilename').value.trim() || ('file_' + Date.now());
    
    if (!validateRequired(assignId) || !validateRequired(filename)) {
      showError('Please select assignment and provide a filename');
      return;
    }
    
    submitAssignment(stuId, assignId, filename);
    showSuccess('Submission saved successfully');
    document.getElementById('submitFilename').value = '';
    renderStudentAssignments(stuId);
    renderStudentAnalytics();
  });
}

// Render attendance chart with predictions
function renderStudentAttendanceChart(studentId) {
  const container = document.getElementById('studentAttendanceChart');
  if (!container) return;
  
  const trends = predictAttendanceTrend(studentId);
  
  // Create a simple visual chart using divs and CSS
  container.innerHTML = `
    <div class="attendance-chart">
      <h4>Attendance Trend</h4>
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${trends.current.percent}%; background: ${trends.current.percent < 75 ? '#ff4444' : '#4caf50'}"></div>
        <span class="progress-text">${trends.current.percent}%</span>
      </div>
      <div class="attendance-stats">
        <div class="stat-item">
          <strong>Present:</strong> ${trends.current.present}/${trends.current.total}
        </div>
        <div class="stat-item">
          <strong>Needed for 75%:</strong> ${trends.current.needed} classes
        </div>
        <div class="stat-item">
          <strong>Trend:</strong> ${trends.trend === 'healthy' ? '✅ Healthy' : '⚠️ Needs Improvement'}
        </div>
      </div>
      ${trends.predictions.length > 0 ? `
        <div class="prediction-section">
          <h5>Predictions (if you attend 80% of next 10 classes):</h5>
          <div class="prediction-list">
            ${trends.predictions.slice(0, 5).map(p => `
              <div class="prediction-item">
                After ${p.class} classes: ${p.prediction.toFixed(1)}%
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderStudentAttendance(studentId){
  const { total, present, percent, needed } = computeAttendance(studentId);
  const container = document.getElementById('studentAttendance');
  
  if (!container) return;
  
  container.innerHTML = `
    <div class="attendance-display">
      <div class="attendance-summary">
        <div class="stat-box">
          <span class="stat-label">Present</span>
          <span class="stat-value">${present}</span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Total</span>
          <span class="stat-value">${total}</span>
        </div>
        <div class="stat-box ${percent < 75 ? 'warn' : 'good'}">
          <span class="stat-label">Percent</span>
          <span class="stat-value">${percent}%</span>
        </div>
      </div>
      <div class="${percent<75?'attendance-warning':'attendance-good'}">
        ${percent < 75 
          ? `⚠️ Classes needed to reach 75%: <strong>${needed}</strong>` 
          : `✅ Your attendance is above the required 75% threshold`}
      </div>
    </div>
  `;
}

// Render detailed attendance table for students
function renderStudentAttendanceTable(studentId) {
  const attendance = read(LS.attendance) || {};
  const records = attendance[studentId] || [];
  const container = document.getElementById('studentAttendanceTable');
  
  if (!container) return;
  
  if (records.length === 0) {
    container.innerHTML = '<div class="small-muted">No attendance records found.</div>';
    return;
  }
  
  // Sort records by date (newest first)
  const sortedRecords = records.sort((a, b) => new Date(b.date) - new Date(a.date));
  
  container.innerHTML = `
    <div class="attendance-table-container">
      <table class="attendance-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Day</th>
            <th>Status</th>
            <th>Semester</th>
          </tr>
        </thead>
        <tbody>
          ${sortedRecords.map(record => {
            const date = new Date(record.date);
            const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
            const formattedDate = date.toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'short', 
              day: 'numeric' 
            });
            
            return `
              <tr class="${record.present ? 'present' : 'absent'}">
                <td>${formattedDate}</td>
                <td>${dayName}</td>
                <td>
                  <span class="status-badge ${record.present ? 'present' : 'absent'}">
                    ${record.present ? '✅ Present' : '❌ Absent'}
                  </span>
                </td>
                <td>Sem ${record.semester || 'N/A'}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
      
      <div class="attendance-summary-table">
        <h4>Summary by Month</h4>
        <div class="monthly-summary">
          ${getMonthlyAttendanceSummary(sortedRecords)}
        </div>
      </div>
    </div>
  `;
}

// Helper function to get monthly attendance summary
function getMonthlyAttendanceSummary(records) {
  const monthlyData = {};
  
  records.forEach(record => {
    const date = new Date(record.date);
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    
    if (!monthlyData[monthKey]) {
      monthlyData[monthKey] = { present: 0, total: 0 };
    }
    
    monthlyData[monthKey].total++;
    if (record.present) {
      monthlyData[monthKey].present++;
    }
  });
  
  return Object.entries(monthlyData)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, data]) => {
      const percent = ((data.present / data.total) * 100).toFixed(1);
      const monthName = new Date(month + '-01').toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long' 
      });
      
      return `
        <div class="month-summary-item">
          <div class="month-name">${monthName}</div>
          <div class="month-stats">
            <span class="stat">${data.present}/${data.total}</span>
            <span class="percent ${percent < 75 ? 'warn' : 'good'}">${percent}%</span>
          </div>
        </div>
      `;
    }).join('');
}

function renderStudentAssignments(studentId){
  const assignments = read(LS.assignments) || [];
  const container = document.getElementById('studentAssignments');
  
  if (!container) return;
  
  if (assignments.length === 0) {
    container.innerHTML = '<div class="small-muted">No assignments available.</div>';
    return;
  }

  container.innerHTML = assignments.map(a => {
    const sub = a.submissions?.[studentId];
    const sectionText = a.classSection ? ` (Section ${a.classSection})` : '';
    return `
      <div class="list-item">
        <div>
          <strong>${a.title}${sectionText}</strong>
          <div class="small-muted">Subject: ${a.subject || 'N/A'} • Due: ${a.due || 'No due date'}</div>
          <div class="small-muted">${a.desc || ""}</div>
        </div>
        <div>${sub ? `✅ Submitted (${sub.filename})` : "❌ Not submitted"}</div>
      </div>
    `;
  }).join("");

  // populate select for submission
  const sel = document.getElementById('submitAssignSelect');
  if(sel){
    sel.innerHTML = assignments.map(a => {
      const sectionText = a.classSection ? ` (Section ${a.classSection})` : '';
      return `<option value="${a.id}">${a.title}${sectionText} (Due: ${a.due || '—'})</option>`;
    }).join('');
  }
}

function submitAssignment(studentId, assignmentId, filename){
  const assignments = read(LS.assignments) || [];
  const a = assignments.find(x=>x.id===assignmentId);
  if(!a) return;
  if(!a.submissions) a.submissions = {};
  a.submissions[studentId] = { filename, submittedAt: nowIso() };
  write(LS.assignments, assignments);
}

/* ---------- Parent UI ---------- */
function renderParentDashboard(){
  const user = getCurrentUser();
  document.getElementById('parentName').innerText = user.name || user.email;
  document.getElementById('parentNameWelcome').innerText = user.name || user.email;
  const stuId = user.linkedStudentId;
  const students = read(LS.students) || {};
  const s = students[stuId];
  
  // Linked student info
  document.getElementById('linkedStudent').innerHTML = s ? `
    <div class="list-item">
      <div>
        <strong>${s.name}</strong>
        <div class="small-muted">${s.rollNo} • ${s.branch} • Year ${s.year} • Sem ${s.semester || 'N/A'}</div>
      </div>
    </div>
  ` : '<div class="small-muted">No linked student.</div>';
  
  // Enhanced attendance with chart
  if(s){
    renderParentAttendanceChart(stuId);
    const { total, present, percent, needed } = computeAttendance(stuId);
    document.getElementById('parentAttendance').innerHTML = `
      <div class="attendance-display">
        <div class="attendance-summary">
          <div class="stat-box">
            <span class="stat-label">Present</span>
            <span class="stat-value">${present}</span>
          </div>
          <div class="stat-box">
            <span class="stat-label">Total</span>
            <span class="stat-value">${total}</span>
          </div>
          <div class="stat-box ${percent < 75 ? 'warn' : 'good'}">
            <span class="stat-label">Percent</span>
            <span class="stat-value">${percent}%</span>
          </div>
        </div>
        <div class="${percent<75?'attendance-warning':'attendance-good'}">
          ${percent < 75 
            ? `⚠️ Classes needed to reach 75%: <strong>${needed}</strong>` 
            : `✅ Your child's attendance is above the required 75% threshold`}
        </div>
      </div>
    `;
    
    // Enhanced grades with trends
    const marksAll = read(LS.marks) || {};
    const m = marksAll[stuId] || [];
    if (m.length > 0) {
      const trends = calculateMarksTrends(stuId);
      document.getElementById('parentGrades').innerHTML = `
        <div class="marks-display">
          <div class="marks-summary">
            <div class="stat-box good">
              <span class="stat-label">Overall Average</span>
              <span class="stat-value">${trends.average}</span>
            </div>
          </div>
          <div style="margin-top:1rem;">
            <h4>Subject-wise Performance:</h4>
            ${trends.trends.map(subj => `
              <div class="list-item">
                <div>
                  <strong>${subj.subject}</strong>
                  <div class="small-muted">Average: ${subj.average} | Latest: ${subj.latest} | 
                  Trend: ${subj.trend === 'up' ? '📈 Up' : subj.trend === 'down' ? '📉 Down' : '➡️ Stable'}</div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      document.getElementById('parentGrades').innerHTML = '<div class="small-muted">No grades yet</div>';
    }
    
    // Fees with better formatting
    document.getElementById('parentFees').innerHTML = `
      <div class="fees-display">
        <div class="stat-box">
          <span class="stat-label">Tuition Fee</span>
          <span class="stat-value">₹${s.feeStructure?.tuition || 0}</span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Transport Fee</span>
          <span class="stat-value">₹${s.feeStructure?.transport || 0}</span>
        </div>
      </div>
    `;
  } else {
    document.getElementById('parentAttendance').innerText = 'No student linked';
    document.getElementById('parentGrades').innerText = '';
    document.getElementById('parentFees').innerText = '';
  }
  renderNotifications(user.id, 'parentNotifs');
}

// Render parent attendance chart
function renderParentAttendanceChart(studentId) {
  const container = document.getElementById('parentAttendanceChart');
  if (!container) return;
  
  const trends = predictAttendanceTrend(studentId);
  
  container.innerHTML = `
    <div class="attendance-chart">
      <h4>Your Child's Attendance Trend</h4>
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${trends.current.percent}%; background: ${trends.current.percent < 75 ? '#ff4444' : '#4caf50'}"></div>
        <span class="progress-text">${trends.current.percent}%</span>
      </div>
      <div class="attendance-stats">
        <div class="stat-item">
          <strong>Present:</strong> ${trends.current.present}/${trends.current.total}
        </div>
        <div class="stat-item">
          <strong>Needed for 75%:</strong> ${trends.current.needed} classes
        </div>
        <div class="stat-item">
          <strong>Trend:</strong> ${trends.trend === 'healthy' ? '✅ Healthy' : '⚠️ Needs Improvement'}
        </div>
      </div>
    </div>
  `;
}

// Send message from parent to faculty
window.sendParentMessage = function() {
  const user = getCurrentUser();
  const message = document.getElementById('parentMessage').value.trim();
  
  if (!validateRequired(message)) {
    showError('Please enter a message');
    return;
  }
  
  const students = read(LS.students) || {};
  const s = students[user.linkedStudentId];
  
  if (!s || !s.faculty) {
    showError('No faculty assigned to your child');
    return;
  }
  
  // Find faculty user
  const users = read(LS.users) || [];
  const faculty = users.find(u => u.email === s.faculty && u.role === 'faculty');
  
  if (!faculty) {
    showError('Faculty not found');
    return;
  }
  
  // Send notification to faculty
  pushNotificationForUser(faculty.id, `Message from ${user.name} (Parent)`, message);
  
  document.getElementById('parentMessage').value = '';
  document.getElementById('messageConfirmation').innerHTML = '<div class="small-muted" style="color:green;">✅ Message sent successfully!</div>';
  
  setTimeout(() => {
    document.getElementById('messageConfirmation').innerHTML = '';
  }, 3000);
};

/* ---------- Notifications rendering ---------- */
function renderNotifications(userId, containerId){
  const notifsAll = read(LS.notifications) || {};
  const arr = notifsAll[userId] || [];
  const c = document.getElementById(containerId);
  if(!c) return;
  
  if (arr.length === 0) {
    c.innerHTML = '<div class="small-muted">No notifications</div>';
    return;
  }
  
  c.innerHTML = arr.map(n => {
    const priorityClass = n.priority === 'high' ? 'high-priority' : n.priority === 'urgent' ? 'urgent-priority' : '';
    const typeIcon = n.title.includes('Attendance') ? '⚠️' : 
                    n.title.includes('Assignment') ? '📝' : 
                    n.title.includes('Event') ? '📅' : '🔔';
    
    return `
      <div class="notification-item ${n.read ? 'read' : 'unread'} ${priorityClass}" onclick="markNotificationAsRead('${n.id}')">
        <div class="notification-content">
          <div class="notification-title">
            <span class="notification-icon">${typeIcon}</span>
            ${n.title}
          </div>
          <div class="notification-body">${n.body}</div>
          <div class="notification-time">${new Date(n.sentAt).toLocaleString()}</div>
        </div>
        <div class="notification-status">
          ${n.read ? '✅' : '🔔'}
        </div>
      </div>
    `;
  }).join('');
}

/* ---------- Generic helper for pages that show notifications on load ---------- */
(function attachAutoRender(){
  // run on load to show notifications on any page if elements exist
  window.addEventListener('load', ()=>{
    const user = getCurrentUser();
    if(!user) return;
    
    // Request notification permission
    requestNotificationPermission();
    
    // pages may have containers named adminNotifs, facultyNotifs, studentNotifications, facultyNotifications, parentNotifs
    ['adminNotifs','facultyNotifs','studentNotifications','facultyNotifications','parentNotifs'].forEach(id=>{
      if(document.getElementById(id)) renderNotifications(user.id, id);
    });
    
    // run attendance checks each time a faculty/admin logs in (simulate)
    if(user.role === 'faculty' || user.role === 'admin') runAttendanceChecksAndNotify();
  });
})();

// Request browser notification permission
function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        console.log('Notification permission granted');
      } else {
        console.log('Notification permission denied');
      }
    });
  }
}
// 🧩 Load all faculty into the dropdown (for Assign Faculty)
function loadFacultyDropdown() {
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const facultyList = users.filter(u => u.role === "faculty");
  const select = document.getElementById("studentFacultySelect");

  if (!select) return; // if not found, skip

  select.innerHTML = ""; // clear old options

  if (facultyList.length === 0) {
    const opt = document.createElement("option");
    opt.textContent = "No faculty found";
    opt.disabled = true;
    select.appendChild(opt);
    return;
  }

  facultyList.forEach(f => {
    const opt = document.createElement("option");
    opt.value = f.email; // unique identifier
    opt.textContent = `${f.name} (${f.branch})`;
    select.appendChild(opt);
  });
}
// 🔐 Change Admin Password

window.addEventListener("load", () => {
  loadFacultyDropdown(); // for student form
  loadFacultyDropdownForAdmin(); // for admin assignment
});
renderEventsList();
// 🧑‍🎓 Show all students
function showAllStudents() {
  const students = JSON.parse(localStorage.getItem("csm_students")) || {};
  const list = Object.values(students);
  const resultDiv = document.getElementById("searchResult");
  resultDiv.innerHTML = "";

  if (list.length === 0) {
    resultDiv.innerHTML = `<div class="small-muted">No students found</div>`;
    return;
  }

  list.forEach(s => {
    const div = document.createElement("div");
    div.className = "list-item";
    div.innerHTML = `
      <div>
        <strong>${s.name}</strong>
        <div class="small-muted">${s.branch || "N/A"} • ${s.rollNo || "N/A"}</div>
      </div>
      <div>
        <button class="btn small" onclick="editStudent('${s.id}')">Edit</button>
        <button class="btn small alt" onclick="deleteStudent('${s.id}')">Delete</button>
      </div>
    `;
    resultDiv.appendChild(div);
  });
}

// 👨‍🏫 Show all faculty
function showAllFaculty() {
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const faculty = users.filter(u => u.role === "faculty");
  const facultyList = document.getElementById("facultyList");
  facultyList.innerHTML = "";

  if (faculty.length === 0) {
    facultyList.innerHTML = `<div class="small-muted">No faculty found</div>`;
    return;
  }

  faculty.forEach(f => {
    const div = document.createElement("div");
    div.className = "list-item";
    div.innerHTML = `
      <div>
        <strong>${f.name}</strong>
        <div class="small-muted">${f.email} • ${f.branch}</div>
      </div>
      <div>
        <button class="btn small" onclick="editFaculty('${f.email}')">Edit</button>
        <button class="btn small alt" onclick="deleteFaculty('${f.email}')">Delete</button>
      </div>
    `;
    facultyList.appendChild(div);
  });
}

// 🔒 Toggle Change Password Section
function toggleChangePassword() {
  const section = document.getElementById("changePasswordSection");
  if (section) {
    section.style.display = section.style.display === "none" ? "block" : "none";
  }
}

function toggleFacultyChangePassword() {
  const section = document.getElementById("facultyChangePasswordSection");
  if (section) {
    section.style.display = section.style.display === "none" ? "block" : "none";
  }
}

function changeFacultyPassword() {
  const oldPass = document.getElementById("facultyOldPassword").value.trim();
  const newPass = document.getElementById("facultyNewPassword").value.trim();

  if (!oldPass || !newPass) {
    alert("⚠️ Please fill in both fields!");
    return;
  }

  const currentUser = getCurrentUser();
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const faculty = users.find(u => u.id === currentUser.id);

  if (!faculty) {
    alert("Faculty not found!");
    return;
  }

  if (faculty.password !== oldPass) {
    alert("❌ Old password is incorrect!");
    return;
  }

  faculty.password = newPass;
  localStorage.setItem("csm_users", JSON.stringify(users));
  
  currentUser.password = newPass;
  sessionStorage.setItem("csm_currentUser", JSON.stringify(currentUser));
  
  alert("✅ Password changed successfully!");
  document.getElementById("facultyOldPassword").value = "";
  document.getElementById("facultyNewPassword").value = "";
  document.getElementById("facultyChangePasswordSection").style.display = "none";
}

function changeStudentPassword() {
  const oldPass = document.getElementById("oldPass").value.trim();
  const newPass = document.getElementById("newPass").value.trim();

  if (!oldPass || !newPass) {
    alert("⚠️ Please fill in both fields!");
    return;
  }

  const currentUser = getCurrentUser();
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const student = users.find(u => u.id === currentUser.id);

  if (!student) {
    alert("Student not found!");
    return;
  }

  if (student.password !== oldPass) {
    alert("❌ Old password is incorrect!");
    return;
  }

  student.password = newPass;
  localStorage.setItem("csm_users", JSON.stringify(users));
  
  currentUser.password = newPass;
  sessionStorage.setItem("csm_currentUser", JSON.stringify(currentUser));
  
  alert("✅ Password changed successfully!");
  document.getElementById("oldPass").value = "";
  document.getElementById("newPass").value = "";
}

// 🔐 Change Admin Password
function changeAdminPassword() {
  const oldPass = document.getElementById("oldPassword").value.trim();
  const newPass = document.getElementById("newPassword").value.trim();

  if (!oldPass || !newPass) {
    alert("⚠️ Please fill in both fields!");
    return;
  }

  const currentUser = getCurrentUser();
  const users = JSON.parse(localStorage.getItem("csm_users")) || [];
  const admin = users.find(u => u.id === currentUser.id);

  if (!admin) {
    alert("Admin not found!");
    return;
  }

  if (admin.password !== oldPass) {
    alert("❌ Old password is incorrect!");
    return;
  }

  admin.password = newPass;
  localStorage.setItem("csm_users", JSON.stringify(users));
  
  // Update session storage
  currentUser.password = newPass;
  sessionStorage.setItem("csm_currentUser", JSON.stringify(currentUser));
  
  alert("✅ Password changed successfully!");
  document.getElementById("oldPassword").value = "";
  document.getElementById("newPassword").value = "";
  document.getElementById("changePasswordSection").style.display = "none";
}
