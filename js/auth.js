/* =========================================================
   LABTECH CLIENTE MÓVIL — AUTENTICACIÓN (conectada al backend real)
   Auth.login / Auth.register llaman a Api.login / Api.register
   (POST /auth/login, POST /auth/register) manteniendo la misma
   interfaz de retorno { ok, user, error } que usaba la simulación.
   ========================================================= */

const Auth = {
  async login(email, password){
    return Api.login(email, password);
  },

  async register({ nombre, telefono, documento, email, password }){
    if(!nombre || !telefono || !documento || !email || !password){
      return { ok:false, error:'Completa todos los campos.' };
    }
    if(password.length < 6) return { ok:false, error:'La contraseña debe tener al menos 6 caracteres.' };
    return Api.register({ nombre, telefono, documento, email, password });
  },

  async logout(){
    await Api.logout();
  },

  isAuthenticated(){
    return Api.isAuthenticated();
  },
};

/* ---------------- interacción de la vista de auth ---------------- */
function setFormLoading(form, loading){
  const btn = form.querySelector('button[type="submit"]');
  if(!btn) return;
  btn.disabled = loading;
  if(loading){
    btn.dataset.originalText = btn.dataset.originalText || btn.textContent;
    btn.textContent = 'Un momento…';
  }else{
    btn.textContent = btn.dataset.originalText || btn.textContent;
  }
}

function initAuthView(){
  const tabs = document.querySelectorAll('.auth-tab');
  const panels = {
    login: document.getElementById('form-login'),
    register: document.getElementById('form-register'),
  };

  function activateTab(name){
    tabs.forEach(t => t.classList.toggle('is-active', t.dataset.tab === name));
    Object.entries(panels).forEach(([key, el]) => el.classList.toggle('hidden', key !== name));
  }

  tabs.forEach(tab => tab.addEventListener('click', () => activateTab(tab.dataset.tab)));

  const loginForm = document.getElementById('form-login');
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('login-error');
    errorEl.textContent = '';

    setFormLoading(loginForm, true);
    const result = await Auth.login(email, password);
    setFormLoading(loginForm, false);

    if(!result.ok){ errorEl.textContent = result.error; return; }
    App.boot();
  });

  const registerForm = document.getElementById('form-register');
  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('register-error');
    errorEl.textContent = '';

    const payload = {
      nombre: document.getElementById('reg-nombre').value.trim(),
      telefono: document.getElementById('reg-telefono').value.trim(),
      documento: document.getElementById('reg-documento').value.trim(),
      email: document.getElementById('reg-email').value.trim(),
      password: document.getElementById('reg-password').value,
    };

    setFormLoading(registerForm, true);
    const result = await Auth.register(payload);
    setFormLoading(registerForm, false);

    if(!result.ok){ errorEl.textContent = result.error; return; }
    App.boot();
  });
}
