/* =========================================================
   LABTECH CLIENTE MÓVIL — CAPA DE DATOS REAL (conectada al backend)
   Reemplaza a DataStore/Auth como fuente de verdad. Habla por HTTP
   con la API de LabTech Minero (Express + Prisma + PostgreSQL).
   Requiere que js/config.js se cargue ANTES que este archivo.
   ========================================================= */

const AUTH_KEY = 'labtechm_auth_v1';

/* ---------------- mapeos backend <-> vistas en español ---------------- */

const ESTADO_BACKEND_TO_LABEL = {
  PENDIENTE_PAGO:   'Pendiente de Pago',
  PAGADO:           'Pagado - En Cola',
  EN_COLA:          'Pagado - En Cola',
  EN_LABORATORIO:   'En Laboratorio',
  EN_ANALISIS:      'En Análisis',
  CONTROL_CALIDAD:  'Control de Calidad',
  TERMINADO:        'Análisis Terminado',
  ENTREGADO:        'Resultados Enviados',
};

const TIPO_BACKEND_TO_LABEL = { OXIDO: 'Óxido', SULFURO: 'Sulfuro' };
const TIPO_LABEL_TO_BACKEND = { 'Óxido': 'OXIDO', 'Sulfuro': 'SULFURO' };

// El backend solo modela UN mineral objetivo por muestra (enum acotado).
// El selector múltiple del formulario sigue disponible para que el cliente
// detalle lo que quiere analizar (va en la descripción), pero el mineral
// "principal" que se envía al backend tiene que ser uno de estos 7.
const MINERAL_LABEL_BACKEND = {
  ORO: 'Oro (Au)', PLATA: 'Plata (Ag)', COBRE: 'Cobre (Cu)',
  PLOMO: 'Plomo (Pb)', ZINC: 'Zinc (Zn)', CARBON: 'Carbón',
  ANTIMONIO: 'Antimonio (Sb)',
};
const MINERAL_BACKEND_KEYS = Object.keys(MINERAL_LABEL_BACKEND);

const METODO_PAGO_UI_TO_BACKEND = { yape: 'YAPE_BUSINESS', bcp: 'TRANSFERENCIA_BCP' };
const METODO_PAGO_BACKEND_TO_UI = { YAPE_BUSINESS: 'yape', TRANSFERENCIA_BCP: 'bcp', CULQI: 'tarjeta' };

/** Convierte una muestra tal como la entrega el backend al "shape" que ya espera app.js. */
function adaptSample(s){
  const mineralLabel = MINERAL_LABEL_BACKEND[s.mineral] || s.mineral;
  return {
    id: s.id,
    codigo: s.codigo,
    tipo: TIPO_BACKEND_TO_LABEL[s.tipoMineral] || s.tipoMineral,
    minerales: [s.mineral],
    mineralesLabels: [mineralLabel],
    obs: s.observaciones || '',
    descripcionCompleta: s.descripcion || '',
    precio: Number(s.precio),
    estado: ESTADO_BACKEND_TO_LABEL[s.estado] || s.estado,
    // true mientras el cliente ya subió su comprobante pero el pago
    // todavía no fue aprobado (ni por staff, ni por el auto-aprobado demo).
    pagoEnRevision: s.payment?.estado === 'EN_REVISION',
    // true si existe CUALQUIER registro de pago (aunque sea solo "PENDIENTE",
    // creado apenas se abre la hoja de pago) — el backend ya no deja borrar
    // la muestra en ese caso, así que el botón "Eliminar" debe ocultarse.
    tienePago: !!s.payment,
    fechaCreacion: s.createdAt,
    fechaPago: s.payment?.pagadoAt || null,
    metodoPago: s.payment ? (METODO_PAGO_BACKEND_TO_UI[s.payment.metodo] || null) : null,
    comprobante: Api.fileUrl(s.payment?.comprobanteUrl),
    boletaUrl: Api.fileUrl(s.invoice?.pdfUrl),
    reportePdfUrl: Api.fileUrl(s.result?.reportePdfUrl),
    resultado: s.result ? {
      leyes: [{ mineral: s.mineral, label: mineralLabel, valor: s.result.ley }],
      metodo: s.result.metodo,
      fechaEmision: s.result.emitidoAt,
      laboratorista: s.result.laboratorista,
    } : null,
  };
}

const Api = {
  /* ---------------- sesión (guardada en localStorage) ---------------- */
  _session(){
    try{ return JSON.parse(localStorage.getItem(AUTH_KEY)) || null; }
    catch(e){ return null; }
  },
  _saveSession(user, accessToken, refreshToken){
    localStorage.setItem(AUTH_KEY, JSON.stringify({ user, accessToken, refreshToken }));
  },
  _clearSession(){
    localStorage.removeItem(AUTH_KEY);
  },
  fileUrl(path){
    if(!path) return null;
    if(path.startsWith('http')) return path;
    return `${CONFIG.API_URL.replace('/api/v1','')}${path}`;
  },

  /* ---------------- fetch con refresh automático de token ---------------- */
  async _request(path, options = {}, retry = true){
    const session = this._session();
    const headers = Object.assign({}, options.headers);
    if(!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if(session?.accessToken) headers['Authorization'] = `Bearer ${session.accessToken}`;

    const res = await fetch(`${CONFIG.API_URL}${path}`, { ...options, headers });

    if(res.status === 401 && retry && session?.refreshToken){
      const refreshed = await this._tryRefresh(session);
      if(refreshed) return this._request(path, options, false);
      this._clearSession();
    }

    const json = await res.json().catch(() => ({}));
    if(!res.ok){
      const message = json?.message || 'Ocurrió un error al conectar con el servidor.';
      throw new Error(message);
    }
    return json?.data ?? json;
  },

  async _tryRefresh(session){
    try{
      const res = await fetch(`${CONFIG.API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if(!res.ok) return false;
      const json = await res.json();
      const data = json?.data ?? json;
      this._saveSession(session.user, data.accessToken, data.refreshToken);
      return true;
    }catch(e){ return false; }
  },

  /* ---------------- autenticación ---------------- */
  async login(email, password){
    try{
      const data = await this._request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      this._saveSession(data.user, data.accessToken, data.refreshToken);
      return { ok: true, user: data.user };
    }catch(e){
      return { ok: false, error: e.message };
    }
  },

  async register({ nombre, telefono, documento, email, password }){
    try{
      const data = await this._request('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ nombre, telefono, documento, email, password }),
      });
      this._saveSession(data.user, data.accessToken, data.refreshToken);
      return { ok: true, user: data.user };
    }catch(e){
      return { ok: false, error: e.message };
    }
  },

  async logout(){
    const session = this._session();
    if(session?.refreshToken){
      try{ await this._request('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: session.refreshToken }) }); }
      catch(e){ /* no-op: cerramos sesión localmente igual */ }
    }
    this._clearSession();
  },

  getCurrentUser(){
    return this._session()?.user || null;
  },

  isAuthenticated(){
    return !!this._session();
  },

  /* ---------------- muestras ---------------- */
  async getSamplesByUser(){
    const result = await this._request('/samples?pageSize=100');
    return (result.items || []).map(adaptSample);
  },

  async getSampleById(id){
    const sample = await this._request(`/samples/${id}`);
    return adaptSample(sample);
  },

  /** Solo funciona mientras la muestra siga "Pendiente de Pago" (el backend lo valida igual). */
  async deleteSample(id){
    return this._request(`/samples/${id}`, { method: 'DELETE' });
  },

  /**
   * @param {string} tipoLabel - 'Óxido' | 'Sulfuro'
   * @param {string[]} mineralesCombo - claves canónicas seleccionadas en el formulario (ORO, PLATA, COBRE, etc.)
   * @param {string} codigo - descripción corta que escribió el cliente
   * @param {string[]} mineralesLabelsElegidos - etiquetas legibles de TODO lo seleccionado, para guardarlo en observaciones
   */
  async createSample({ tipoLabel, mineralesCombo, codigo, mineralesLabelsElegidos }){
    const tipoMineral = TIPO_LABEL_TO_BACKEND[tipoLabel] || 'OXIDO';

    // El backend solo acepta un mineral "principal" de su catálogo acotado.
    // Tomamos el primero de la selección que calce con ese catálogo; si
    // ninguno calza (ej. el cliente solo pidió Fierro o Humedad), usamos ORO
    // como valor por defecto y dejamos el detalle real en la descripción.
    const mineralPrincipal = mineralesCombo.find(m => MINERAL_BACKEND_KEYS.includes(m)) || 'ORO';

    const descripcion = `Análisis solicitados: ${mineralesLabelsElegidos.join(', ')}`;

    const sample = await this._request('/samples', {
      method: 'POST',
      body: JSON.stringify({
        tipoMineral,
        mineral: mineralPrincipal,
        descripcion,
        observaciones: codigo,
      }),
    });
    return adaptSample(sample);
  },

  /* ---------------- pagos ---------------- */
  async initiatePayment(sampleId, metodoUi){
    const metodo = METODO_PAGO_UI_TO_BACKEND[metodoUi] || 'YAPE_BUSINESS';
    return this._request(`/payments/${sampleId}/initiate`, {
      method: 'POST',
      body: JSON.stringify({ metodo }),
    });
  },

  async uploadComprobante(sampleId, file){
    const form = new FormData();
    form.append('comprobante', file);
    const session = this._session();
    const res = await fetch(`${CONFIG.API_URL}/payments/${sampleId}/comprobante`, {
      method: 'POST',
      headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
      body: form,
    });
    const json = await res.json().catch(() => ({}));
    if(!res.ok) throw new Error(json?.message || 'No se pudo subir el comprobante.');
    return json?.data ?? json;
  },
};