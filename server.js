const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./database');
const app = express();

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(session({ secret: 'asu-secret', resave: false, saveUninitialized: false }));

// Middleware: Check Auth
const auth = (req, res, next) => {
  if (!req.session.user) return res.redirect('/login');
  next();
};

// --- Routes ---

app.get('/', (req, res) => res.render('index', { user: req.session.user }));

app.get('/register', (req, res) => res.render('register', { error: null }));
app.post('/register', (req, res) => {
  const { name, email, password, role } = req.body;
  if (!email.endsWith('@eng.asu.edu.eg')) {
    return res.render('register', { error: "Must use @eng.asu.edu.eg email" });
  }
  const hash = bcrypt.hashSync(password, 10);
  try {
    db.prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)').run(name, email, hash, role);
    res.redirect('/login');
  } catch (e) { res.render('register', { error: "Email already exists" }); }
});

app.get('/login', (req, res) => res.render('login', { error: null }));
app.post('/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (user && bcrypt.compareSync(password, user.password)) {
    req.session.user = user;
    return res.redirect('/dashboard');
  }
  res.render('login', { error: "Invalid credentials" });
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

app.get('/dashboard', auth, (req, res) => {
  const user = req.session.user;
  if (user.role === 'admin') {
    const courses = db.prepare('SELECT * FROM courses').all();
    res.render('dashboard-admin', { user, courses });
  } else if (user.role === 'student') {
    const enrolled = db.prepare(`
      SELECT courses.* FROM courses 
      JOIN enrollments ON courses.id = enrollments.course_id 
      WHERE enrollments.student_id = ? AND enrollments.status = 'Approved'
    `).all(user.id);
    res.render('dashboard-student', { user, enrolled });
  } else {
    res.send("Professor Dashboard - Placeholder");
  }
});

// Course Search & Enrollment
app.get('/courses', auth, (req, res) => {
  const search = req.query.q || '';
  const dept = req.query.dept || '';
  let query = 'SELECT * FROM courses WHERE (name LIKE ? OR code LIKE ?)';
  const params = [`%${search}%`, `%${search}%`];
  
  if (dept) {
    query += ' AND department = ?';
    params.push(dept);
  }
  
  const courses = db.prepare(query).all(...params);
  res.render('courses', { user: req.session.user, courses, search, dept });
});

app.post('/courses/create', auth, (req, res) => {
  if (req.session.user.role !== 'admin') return res.status(403).send("Unauthorized");
  const { code, name, description, instructor, department, semester } = req.body;
  db.prepare('INSERT INTO courses (code, name, description, instructor, department, semester) VALUES (?, ?, ?, ?, ?, ?)').run(code, name, description, instructor, department, semester);
  res.redirect('/dashboard');
});

app.post('/courses/enroll/:id', auth, (req, res) => {
  db.prepare('INSERT INTO enrollments (student_id, course_id) VALUES (?, ?)').run(req.session.user.id, req.params.id);
  res.redirect('/courses');
});

app.listen(3000, () => console.log('Server running on http://localhost:3000'));
