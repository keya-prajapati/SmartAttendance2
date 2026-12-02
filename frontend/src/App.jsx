import { useCallback, useEffect, useRef, useState } from "react";

import {
  GraduationCap,
  ShieldCheck,
  BarChart3,
  Bell,
  Users,
  ClipboardCheck,
  ArrowRight,
  Menu,
  X,
  LogIn,
  UserPlus,
  Lock,
  Phone,
  User,
  Eye,
  EyeOff,
} from "lucide-react";

/* DASHBOARD: role ke hisab se Admin / Teacher / Student dashboard kholta hai */
import RoleDashboard from "./dashboard/RoleDashboardPage";
import ThemeToggle from "./ThemeToggle";
import { useTheme } from "./theme";

import "./App.css";

const API_URL = String(import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
const PORTFOLIO_MODE = !API_URL;
const DEFAULT_SCHOOL_NAME = "School Attendance System";
const normalizeSchoolName = (value) => {
  const name = String(value || "").trim();
  return !name || name.toLowerCase() === "school name" ? DEFAULT_SCHOOL_NAME : name;
};

const today = new Date();

/* DASHBOARD: page refresh ke baad bhi user logged-in rahe */
function getSavedUser() {
  try {
    const token = localStorage.getItem("token");

    const user = JSON.parse(
      localStorage.getItem("user")
    );

    return token && user ? user : null;
  } catch {
    return null;
  }
}

/* =========================================================
   APP
========================================================= */

function App() {
  /* ---------- Landing page ---------- */

  const [menuOpen, setMenuOpen] = useState(false);
  const [school, setSchool] = useState({ schoolName: DEFAULT_SCHOOL_NAME, logoDataUrl: null, address: "", phone: "", email: "" });

  useTheme();

  useEffect(() => {
    if (PORTFOLIO_MODE) return undefined;
    let active = true;
    fetch(`${API_URL}/api/school/branding`).then((r) => r.ok ? r.json() : null).then((value) => {
      if (active && value) setSchool((s) => ({ ...s, ...value, schoolName: normalizeSchoolName(value.schoolName || s.schoolName) }));
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    document.title = `${school.schoolName || DEFAULT_SCHOOL_NAME} | Attendance Portal`;
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = school.logoDataUrl || "/favicon.svg";
  }, [school.schoolName, school.logoDataUrl]);


  /* ---------- DASHBOARD: logged-in user ---------- */

  const [user, setUser] = useState(getSavedUser);

  /* ---------- Authentication ---------- */

  const [authPage, setAuthPage] = useState(null);

  const [authLoading, setAuthLoading] = useState(false);

  const [authError, setAuthError] = useState("");

  const [authSuccess, setAuthSuccess] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const authBoxRef = useRef(null);
  const authTriggerRef = useRef(null);

  /* ---------- Login ---------- */

  const [loginData, setLoginData] = useState({
    username: "",
    password: "",
    role: "Teacher",
  });

  /* ---------- Register ---------- */

  const [registerData, setRegisterData] = useState({
    fullName: "",
    username: "",
    password: "",
    role: "Teacher",
    phone: "",
  });

  /* =========================================================
     ATTENDANCE STATS
  ========================================================= */


  /* =========================================================
     OPEN AUTH
  ========================================================= */

  const openLogin = () => {
    authTriggerRef.current = document.activeElement;
    setAuthPage("login");

    setAuthError("");

    setAuthSuccess("");

    setShowPassword(false);

    setMenuOpen(false);
  };

  const openRegister = () => {
    authTriggerRef.current = document.activeElement;
    setAuthPage("register");

    setAuthError("");

    setAuthSuccess("");

    setShowPassword(false);

    setMenuOpen(false);
  };

  const closeAuth = useCallback(() => {
    setAuthPage(null);

    setAuthError("");

    setAuthSuccess("");

    setShowPassword(false);
    requestAnimationFrame(() => authTriggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!authPage) return undefined;
    const box = authBoxRef.current;
    box?.querySelector("input, select, button")?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeAuth();
        return;
      }
      if (event.key !== "Tab" || !box) return;
      const focusable = [...box.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [authPage, closeAuth]);

  /* =========================================================
     LOGIN API
  ========================================================= */

  const handleLogin = async (event) => {
  event.preventDefault();

  setAuthError("");
  setAuthSuccess("");
  setAuthLoading(true);
try {
  const loginPayload = {
    username: loginData.username.trim(),
    password: loginData.password,
    role: loginData.role.trim(),
  };

  const response = await fetch(
    `${API_URL}/api/auth/login`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(loginPayload),
    }
  );
  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.message || "Login failed."
    );
  }

  const returnedRole = String(data?.user?.role || "").trim();
  if (typeof data?.token !== "string" || !data.token || data?.user?.userId == null || !returnedRole) {
    throw new Error("The server returned an incomplete login response. Please try again.");
  }

  if (returnedRole.toLowerCase() !== loginPayload.role.toLowerCase()) {
    throw new Error(
      `This account is not registered as ${loginPayload.role}.`
    );
  }

  localStorage.setItem("token", data.token);

  localStorage.setItem(
    "user",
    JSON.stringify(data.user)
  );

  setLoginData({
    username: "",
    password: "",
    role: loginPayload.role,
  });
    closeAuth();
    setUser(data.user);

  } catch (error) {
    console.error("Login error:", error);

    setAuthError(
      error.message || "Unable to login."
    );
  } finally {
    setAuthLoading(false);
  }
};
  /* =========================================================
     REGISTER API
  ========================================================= */

  const handleRegister = async (event) => {
    event.preventDefault();

    setAuthError("");

    setAuthSuccess("");

    setAuthLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/api/auth/register`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(
            registerData
          ),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            "Registration failed."
        );
      }

      setAuthSuccess(
        "Registration successful! Please login."
      );

      /* Clear form */

      setRegisterData({
        fullName: "",
        username: "",
        password: "",
        role: "Teacher",
        phone: "",
      });

      /* Open login after 1 sec */

      setTimeout(() => {
        setAuthPage("login");

        setAuthSuccess(
          "Registration successful. Please login."
        );
      }, 1000);
    } catch (error) {
      console.error(
        "Registration error:",
        error
      );

      setAuthError(
        error.message ||
          "Unable to register."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  /* =========================================================
     DASHBOARD: LOGOUT
  ========================================================= */

  const handleLogout = () => {
    localStorage.removeItem("token");

    localStorage.removeItem("user");

    setUser(null);
  };

  /* =========================================================
     DASHBOARD: LOGGED-IN USER -> ROLE BASED DASHBOARD

     Admin   -> AdminDashboard
     Teacher -> TeacherDashboard
     Student -> StudentDashboard

     (RoleDashboard khud user.role padhkar sahi dashboard chunta hai.)

     IMPORTANT: ye hamesha saare hooks ke BAAD
     aur main return se PEHLE hona chahiye.
  ========================================================= */

  if (user && !PORTFOLIO_MODE) {
    return (
      <RoleDashboard
        onLogout={handleLogout}
      />
    );
  }

  /* =========================================================
     RETURN  (LANDING PAGE)
  ========================================================= */

  return (
    <div className="app">

      {/* =====================================================
          AUTH MODAL
      ===================================================== */}

      {authPage && (
        <div className="auth-overlay">

          <div className="auth-box" ref={authBoxRef} role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title">

            {/* Close */}

            <button
              className="auth-close"
              onClick={closeAuth}
              type="button"
              aria-label="Close authentication dialog"
            >
              <X size={20} />
            </button>

            {/* Logo */}

            <div className="auth-logo">
              <div className="brand-icon">{school.logoDataUrl ? <img src={school.logoDataUrl} alt={`${school.schoolName} logo`} /> : <GraduationCap size={26} />}</div>
              <strong>{school.schoolName}</strong>
            </div>

            {/* =================================================
                LOGIN
            ================================================= */}

            {PORTFOLIO_MODE ? (
              <>
                <div className="auth-heading">
                  <span className="auth-small-title">Portfolio preview</span>
                  <h2 id="auth-dialog-title">Backend not connected</h2>
                  <p>Login, registration, dashboards, and live school data require a connected backend. This public portfolio preview does not connect to a school system.</p>
                </div>
                <button className="auth-submit" type="button" onClick={closeAuth}>
                  Return to preview
                </button>
              </>
            ) : authPage === "login" ? (
              <>
                <div className="auth-heading">

                  <span className="auth-small-title">
                    {school.schoolName}
                  </span>

                  <h2 id="auth-dialog-title">
                    Welcome back
                  </h2>

                  <p>
                    Sign in with the account provided for your role.
                  </p>

                </div>

                <form
                  onSubmit={handleLogin}
                  className="auth-form"
                >

                  {/* Username */}

                  <div className="form-group">

                    <label htmlFor="login-username">
                      Username
                    </label>

                    <div className="input-box">

                      <User
                        size={18}
                      />

                      <input
                        id="login-username"
                        type="text"
                        placeholder="Enter username"
                        value={
                          loginData.username
                        }
                        onChange={(event) =>
                          setLoginData({
                            ...loginData,
                            username:
                              event.target.value,
                          })
                        }
                        required
                        autoComplete="username"
                      />

                    </div>

                  </div>

                  {/* Password */}

                  <div className="form-group">

                    <label htmlFor="login-password">
                      Password
                    </label>

                    <div className="input-box">

                      <Lock
                        size={18}
                      />

                      <input
                        id="login-password"
                        type={
                          showPassword
                            ? "text"
                            : "password"
                        }
                        placeholder="Enter password"
                        value={
                          loginData.password
                        }
                        onChange={(event) =>
                          setLoginData({
                            ...loginData,
                            password:
                              event.target.value,
                          })
                        }
                        required
                        autoComplete="current-password"
                      />

                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() =>
                          setShowPassword(
                            !showPassword
                          )
                        }
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? (
                          <EyeOff
                            size={18}
                          />
                        ) : (
                          <Eye
                            size={18}
                          />
                        )}
                      </button>

                    </div>

                  </div>

                  {/* Role */}

                  <div className="form-group">

                    <label htmlFor="login-role">
                      Login as
                    </label>

                    <select
                      id="login-role"
                      value={
                        loginData.role
                      }
                      onChange={(event) =>
                        setLoginData({
                          ...loginData,
                          role: event.target.value,
                        })
                      }
                    >

                      <option value="Admin">Admin</option>

                      <option value="Teacher">
                        Teacher
                      </option>

                      <option value="Student">
                        Student
                      </option>

                      <option value="Parent">
                        Parent
                      </option>

                    </select>

                  </div>
                  <p className="role-help">Choose the role assigned to your account: Admin, Teacher, Student, or Parent. Your school administrator provides account credentials.</p>

                  {/* Error */}

                  {authError && (
                    <div className="auth-error" role="alert">
                      {authError}
                    </div>
                  )}

                  {/* Success */}

                  {authSuccess && (
                    <div className="auth-success" role="status">
                      {authSuccess}
                    </div>
                  )}

                  {/* Submit */}

                  <button
                    type="submit"
                    className="auth-submit"
                    disabled={authLoading}
                  >

                    {authLoading
                      ? "Signing in..."
                      : "Sign In"}

                    {!authLoading && (
                      <LogIn
                        size={18}
                      />
                    )}

                  </button>

                </form>

                {/* Switch */}

                <div className="auth-switch">

                  <span>
                    Don't have an account?
                  </span>

                  <button
                    type="button"
                    onClick={openRegister}
                  >
                    Create account
                  </button>

                </div>
              </>
            ) : (

              /* =================================================
                 REGISTER
              ================================================= */

              <>

                <div className="auth-heading">

                  <span className="auth-small-title">
                    {school.schoolName}
                  </span>

                  <h2 id="auth-dialog-title">
                    Create account
                  </h2>

                  <p>
                    Register a new
                    SmartAttendance account
                  </p>

                </div>

                <form
                  onSubmit={handleRegister}
                  className="auth-form"
                >

                  {/* Full Name */}

                  <div className="form-group">

                    <label htmlFor="register-full-name">
                      Full Name
                    </label>

                    <div className="input-box">

                      <User
                        size={18}
                      />

                      <input
                        id="register-full-name"
                        type="text"
                        placeholder="Enter full name"
                        value={
                          registerData.fullName
                        }
                        onChange={(event) =>
                          setRegisterData({
                            ...registerData,
                            fullName:
                              event.target.value,
                          })
                        }
                        required
                        autoComplete="name"
                      />

                    </div>

                  </div>

                  {/* Username */}

                  <div className="form-group">

                    <label htmlFor="register-username">
                      Username
                    </label>

                    <div className="input-box">

                      <UserPlus
                        size={18}
                      />

                      <input
                        id="register-username"
                        type="text"
                        placeholder="Choose username"
                        value={
                          registerData.username
                        }
                        onChange={(event) =>
                          setRegisterData({
                            ...registerData,
                            username:
                              event.target.value,
                          })
                        }
                        required
                        autoComplete="username"
                      />

                    </div>

                  </div>

                  {/* Phone */}

                  <div className="form-group">

                    <label htmlFor="register-phone">
                      Phone
                    </label>

                    <div className="input-box">

                      <Phone
                        size={18}
                      />

                      <input
                        id="register-phone"
                        type="tel"
                        placeholder="Enter phone number"
                        value={
                          registerData.phone
                        }
                        onChange={(event) =>
                          setRegisterData({
                            ...registerData,
                            phone:
                              event.target.value,
                          })
                        }
                        autoComplete="tel"
                      />

                    </div>

                  </div>

                  {/* Password */}

                  <div className="form-group">

                    <label htmlFor="register-password">
                      Password
                    </label>

                    <div className="input-box">

                      <Lock
                        size={18}
                      />

                      <input
                        id="register-password"
                        type={
                          showPassword
                            ? "text"
                            : "password"
                        }
                        placeholder="Create password"
                        value={
                          registerData.password
                        }
                        onChange={(event) =>
                          setRegisterData({
                            ...registerData,
                            password:
                              event.target.value,
                          })
                        }
                        minLength={8}
                        required
                        autoComplete="new-password"
                      />

                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() =>
                          setShowPassword(
                            !showPassword
                          )
                        }
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? (
                          <EyeOff
                            size={18}
                          />
                        ) : (
                          <Eye
                            size={18}
                          />
                        )}
                      </button>

                    </div>

                  </div>

                  {/* Role */}

                  <div className="form-group">

                    <label htmlFor="register-role">
                      Register as
                    </label>

                    <select
                      id="register-role"
                      value={
                        registerData.role
                      }
                      onChange={(event) =>
                        setRegisterData({
                          ...registerData,
                          role: event.target.value,
                        })
                      }
                    >

                      <option value="Teacher">
                        Teacher
                      </option>

                      <option value="Student">
                        Student
                      </option>

                    </select>

                  </div>

                  {/* Error */}

                  {authError && (
                    <div className="auth-error" role="alert">
                      {authError}
                    </div>
                  )}

                  {/* Success */}

                  {authSuccess && (
                    <div className="auth-success" role="status">
                      {authSuccess}
                    </div>
                  )}

                  {/* Submit */}

                  <button
                    type="submit"
                    className="auth-submit"
                    disabled={authLoading}
                  >

                    {authLoading
                      ? "Creating..."
                      : "Create Account"}

                    {!authLoading && (
                      <UserPlus
                        size={18}
                      />
                    )}

                  </button>

                </form>

                {/* Switch */}

                <div className="auth-switch">

                  <span>
                    Already have an account?
                  </span>

                  <button
                    type="button"
                    onClick={openLogin}
                  >
                    Sign in
                  </button>

                </div>

              </>
            )}

          </div>

        </div>
      )}

      {/* =====================================================
          NAVBAR
      ===================================================== */}

      <header className="navbar">

        <div className="nav-container">

          {/* BRAND */}

          <div className="brand">

            <div className="brand-icon">{school.logoDataUrl ? <img src={school.logoDataUrl} alt="" /> : <GraduationCap size={25} />}</div>

            <div>

              <h2>
                {school.schoolName}
              </h2>

              <span>
                Attendance Portal
              </span>

            </div>

          </div>

          {/* NAVIGATION */}

          <nav
          id="landing-navigation"
          className={
              menuOpen
                ? "nav-links mobile-open"
                : "nav-links"
            }
          >

            <a
              href="#home"
              onClick={() =>
                setMenuOpen(false)
              }
            >
              Home
            </a>

            <a
              href="#features"
              onClick={() =>
                setMenuOpen(false)
              }
            >
              Features
            </a>

            <a
              href="#about"
              onClick={() =>
                setMenuOpen(false)
              }
            >
              About
            </a>
            <a href="#support" onClick={() => setMenuOpen(false)}>Help</a>

            <button
              className="login-nav-btn"
              onClick={openLogin}
            >
              Sign In
              <ArrowRight
                size={16}
              />
            </button>

          </nav>

          {/* ACTIONS */}

          <div className="nav-actions">

            <ThemeToggle />

            <button
              className="menu-btn"
              onClick={() =>
                setMenuOpen(!menuOpen)
              }
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={menuOpen}
              aria-controls="landing-navigation"
            >

              {menuOpen ? (
                <X />
              ) : (
                <Menu />
              )}

            </button>

          </div>

        </div>

      </header>

      {/* =====================================================
          HERO
      ===================================================== */}

      <main id="home">

        <section className="hero">

          <div className="hero-container">

            {/* HERO CONTENT */}

            <div className="hero-content">

              <div className="hero-badge">

                <span></span>

                Attendance for your whole school

              </div>

              <h1>

                One place for school attendance.

              </h1>

              <p>

                Admins and teachers manage attendance while students and parents follow records and stay connected through one secure school platform.

              </p>

              <div className="hero-buttons">

                <button
                  className="primary-btn"
                  onClick={openLogin}
                >

                  Sign In

                  <ArrowRight
                    size={18}
                  />

                </button>

                <a
                  href="#features"
                  className="secondary-btn"
                >
                  Explore Features
                </a>

              </div>

              <div className="hero-trust">

                <ShieldCheck
                  size={18}
                />

                Secure • Organized • Easy
                to use

              </div>

              {PORTFOLIO_MODE && (
                <p className="portfolio-notice" role="status">
                  Portfolio preview — not a live school installation. Login, registration, dashboards, and data-backed features require a connected backend.
                </p>
              )}

            </div>

            <div className="dashboard-preview">
              <span className="preview-label">Product preview</span>
              <h2>Tools for everyday school attendance</h2>
              <p>This is a feature overview, not live school data.</p>
              <ul className="preview-features">
                <li><ClipboardCheck size={20}/><span><strong>Attendance</strong><small>Record and review class attendance</small></span></li>
                <li><BarChart3 size={20}/><span><strong>Reports</strong><small>Follow attendance history and trends</small></span></li>
                <li><Bell size={20}/><span><strong>Notifications</strong><small>Keep families informed</small></span></li>
                <li><Users size={20}/><span><strong>Role-based access</strong><small>Dedicated tools for each school role</small></span></li>
              </ul>
            </div>

          </div>

        </section>

        {/* =====================================================
            FEATURES
        ===================================================== */}

        <section
          id="features"
          className="features-section"
        >

          <div className="section-heading">

            <span>
              FEATURES
            </span>

            <h2>
              Everything you need to
              manage attendance
            </h2>

            <p>
              Simple tools for schools
              and institutions to manage
              attendance efficiently.
            </p>

          </div>

          <div className="features-grid">

            <Feature
              icon={
                <ClipboardCheck />
              }
              title="Easy Attendance"
              text="Teachers can mark student attendance quickly and efficiently."
            />

            <Feature
              icon={
                <BarChart3 />
              }
              title="Attendance Reports"
              text="View attendance records and monitor student attendance."
            />

            <Feature
              icon={
                <Bell />
              }
              title="Parent Notifications"
              text="Keep parents informed when a student is marked absent."
            />

            <Feature
              icon={
                <ShieldCheck />
              }
              title="Secure Access"
              text="Role-based access keeps administrator, teacher and student data protected."
            />

            <Feature
              icon={
                <Users />
              }
              title="Student Management"
              text="Manage student information and attendance records from one place."
            />

            <Feature
              icon={
                <GraduationCap />
              }
              title="Role Based Dashboard"
              text="Role-specific spaces for administrators, teachers, students and parents."
            />

          </div>

        </section>

        {/* =====================================================
            ABOUT
        ===================================================== */}

        <section
          id="about"
          className="about-section"
        >

          <div className="about-container">

            <div>

              <span className="section-small">
                ABOUT SMARTATTENDANCE
              </span>

              <h2>

                One system.
                <br />

                Four roles.
                <br />

                Complete control.

              </h2>

            </div>

            <div className="about-text">

              <p>
                {school.schoolName} brings
                administrators, teachers, students and
                parents together in one
                organized platform.
              </p>

              <p>
                Administrators can manage
                students and monitor attendance,
                teachers can mark attendance and
                generate reports, while students
                can view their attendance history.
              </p>

              <button
                className="text-btn"
                onClick={openLogin}
              >

                Sign In to continue

                <ArrowRight
                  size={17}
                />

              </button>

            </div>

          </div>

        </section>

        <section id="support" className="support-section" aria-labelledby="support-title">
          <div className="support-card">
            <div>
              <span className="section-small">Need access?</span>
              <h2 id="support-title">Your school administrator provides your account credentials.</h2>
              <p>Choose the role assigned to you when signing in. If you need help accessing your account, contact your school using the details below when available.</p>
              {(school.email || school.phone) && <div className="support-contacts">
                {school.email && <a href={`mailto:${school.email}`}>Email {school.email}</a>}
                {school.phone && <a href={`tel:${school.phone}`}>Call {school.phone}</a>}
              </div>}
            </div>
            <button className="primary-btn" onClick={openLogin}>Sign In <ArrowRight size={18}/></button>
          </div>
        </section>

      </main>

      {/* =====================================================
          FOOTER
      ===================================================== */}

      <footer>

        <div className="footer-container">

            <div className="brand footer-brand">

            <div className="brand-icon">{school.logoDataUrl ? <img src={school.logoDataUrl} alt="" /> : <GraduationCap size={22} />}</div>

            <div>

              <h3>
                {school.schoolName}
              </h3>

              <span>
                Attendance Portal
              </span>
              {(school.address || school.phone || school.email) && <small className="school-contact">{[school.address, school.phone, school.email].filter(Boolean).join(" · ")}</small>}

            </div>

          </div>

          <p>
            © {today.getFullYear()}
            {" "}
            {school.schoolName}.
            All rights reserved.
          </p>

        </div>

      </footer>

    </div>
  );
}

/* =========================================================
   FEATURE COMPONENT
========================================================= */

function Feature({
  icon,
  title,
  text,
}) {
  return (
    <div className="feature-card">

      <div className="feature-icon">
        {icon}
      </div>

      <h3>
        {title}
      </h3>

      <p>
        {text}
      </p>

      <ArrowRight
        className="feature-arrow"
        size={18}
      />

    </div>
  );
}

export default App;
