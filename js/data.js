/* =========================================================
   LABTECH CLIENTE MÓVIL — CAPA DE DATOS (simulación con localStorage)
   Reemplazar por fetch() a tu API cuando el backend esté listo.
   Las firmas de función están pensadas para mapear 1:1 a endpoints REST.
   ========================================================= */

const DB_KEYS = {
  USERS:   'labtechm_users',
  SESSION: 'labtechm_session',
  SAMPLES: 'labtechm_samples',
};

// 7 pasos de seguimiento, tal como los ve el cliente en la app
const ESTADOS = [
  'Pendiente de Pago',
  'Pagado - En Cola',
  'En Laboratorio',
  'En Análisis',
  'Control de Calidad',
  'Análisis Terminado',
  'Resultados Enviados',
];

const PRECIO_BASE = 60;
const RECARGO_SULFURO = 15; // análisis más complejo

/**
 * Catálogo de minerales/parámetros analizables (según lista de tarifario de laboratorio).
 * `combo` es la clave canónica usada para detectar combos especiales; varias
 * presentaciones de un mismo elemento (ej. Cobre Total / Cobre Soluble) comparten
 * la misma clave de combo porque cualquiera de las dos cuenta para el descuento.
 */
const MINERAL_LABELS = {
  ORO: 'Oro (Au)',
  PLATA: 'Plata (Ag)',
  COBRE_TOTAL: 'Cobre Total (Cu)',
  COBRE_SOLUBLE: 'Cobre Soluble (Cu sol)',
  PLOMO_TOTAL: 'Plomo Total (Pb)',
  PLOMO_SOLUBLE: 'Plomo Soluble (Pb sol)',
  ZINC_TOTAL: 'Zinc Total (Zn)',
  ZINC_SOLUBLE: 'Zinc Soluble (Zn sol)',
  FIERRO: 'Fierro (Fe)',
  ARSENICO: 'Arsénico (As)',
  ANTIMONIO: 'Antimonio (Sb)',
  AZUFRE: 'Azufre (S)',
  CLORO: 'Cloro (Cl)',
  BISMUTO: 'Bismuto (Bi)',
  FOSFORO: 'Fósforo (P)',
  CADMIO: 'Cadmio (Cd)',
  ALUMINIO: 'Aluminio (Al)',
  ALUMINA: 'Alúmina (Al₂O₃)',
  SILICE: 'Sílice (SiO₂)',
  MANGANESO: 'Manganeso (Mn)',
  TITANIO: 'Titanio (Ti)',
  HUMEDAD: 'Humedad',
  PH: 'PH',
  EXCESO_MUESTRA: 'Exceso de Muestra',
  CARBON_ACTIVADO: 'Carbón activado',
  GRANULOMETRICO: 'Análisis granulométrico',
  CONDUCTIVIDAD: 'Conductividad',
  FLUORESCENCIA: 'Barrido método fluorescencia',
};

/**
 * Combos especiales con descuento. Ordenados de mayor a menor precio:
 * al recorrerlos en este orden, el primer combo cuyos elementos estén
 * TODOS presentes en la selección del cliente es, por construcción,
 * el de mayor valor (porque cada combo incluye los elementos del anterior).
 */
const COMBOS = [
  { nombre: 'Oro + Plata + Cobre + Plomo + Zinc', elementos: ['ORO', 'PLATA', 'COBRE', 'PLOMO', 'ZINC'], precio: 360 },
  { nombre: 'Oro + Plata + Cobre + Arsénico + Antimonio', elementos: ['ORO', 'PLATA', 'COBRE', 'ARSENICO', 'ANTIMONIO'], precio: 220 },
  { nombre: 'Oro + Plata + Cobre + Arsénico', elementos: ['ORO', 'PLATA', 'COBRE', 'ARSENICO'], precio: 160 },
  { nombre: 'Oro + Plata + Cobre', elementos: ['ORO', 'PLATA', 'COBRE'], precio: 110 },
];

const DataStore = {
  /* ---------------- utilidades ---------------- */
  _read(key, fallback){
    try{
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    }catch(e){ return fallback; }
  },
  _write(key, value){
    try{
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    }catch(e){
      // localStorage puede fallar por: origen file:// (abrir el HTML con
      // doble clic en vez de servirlo por http), modo privado de Safari,
      // cuota llena, o el navegador con almacenamiento bloqueado.
      // Antes este error no se capturaba y tumbaba TODO el arranque de la
      // app (se quedaba trabada en el splash) porque Auth.seedDemoUser()
      // llama a _write() de forma síncrona antes de que App.boot() llegue
      // a ejecutarse. Ahora se degrada con gracia: la app sigue funcionando
      // en memoria durante esta sesión, aunque no persista entre recargas.
      console.error('[DataStore] No se pudo escribir en localStorage:', e);
      return false;
    }
  },
  uid(prefix='ID'){
    return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random()*900+100)}`;
  },

  /* ---------------- usuarios ---------------- */
  getUsers(){ return this._read(DB_KEYS.USERS, []); },
  saveUsers(users){ this._write(DB_KEYS.USERS, users); },

  findUserByEmail(email){
    return this.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  },

  createUser({ nombre, telefono, documento, email, password }){
    const users = this.getUsers();
    const user = {
      id: this.uid('CLI'),
      nombre, telefono, documento, email,
      password, // demo únicamente: en producción, nunca guardar en texto plano
      creado: new Date().toISOString(),
    };
    users.push(user);
    this.saveUsers(users);
    return user;
  },

  /* ---------------- sesión ---------------- */
  getSession(){ return this._read(DB_KEYS.SESSION, null); },
  setSession(userId){ this._write(DB_KEYS.SESSION, { userId, since: Date.now() }); },
  clearSession(){ localStorage.removeItem(DB_KEYS.SESSION); },

  getCurrentUser(){
    const session = this.getSession();
    if(!session) return null;
    return this.getUsers().find(u => u.id === session.userId) || null;
  },

  /* ---------------- muestras ---------------- */
  getAllSamples(){ return this._read(DB_KEYS.SAMPLES, []); },
  saveAllSamples(samples){ this._write(DB_KEYS.SAMPLES, samples); },

  getSamplesByUser(userId){
    return this.getAllSamples()
      .filter(s => s.userId === userId)
      .sort((a,b) => new Date(b.fechaCreacion) - new Date(a.fechaCreacion));
  },

  getSampleById(id){
    return this.getAllSamples().find(s => s.id === id) || null;
  },

  /**
   * Cálculo de precio "base" (sin selección de minerales) — se mantiene por
   * compatibilidad y como fallback. El cálculo real y completo (con combos)
   * vive en `App.calcularPrecio()` en js/app.js, que es quien conoce la
   * selección de minerales al momento de cotizar.
   */
  calcularPrecio(tipo){
    return PRECIO_BASE + (tipo === 'Sulfuro' ? RECARGO_SULFURO : 0);
  },

  /**
   * Crea una muestra con uno o varios minerales a analizar.
   * @param {string[]} minerales - claves canónicas seleccionadas (ej. ['ORO','PLATA','COBRE'])
   * @param {number} precio - precio ya calculado por App.calcularPrecio() (incluye combos + recargo)
   */
  createSample({ userId, tipo, minerales, codigo, obs, precio }){
    const samples = this.getAllSamples();
    const sample = {
      id: this.uid('LTM'),
      userId,
      codigo,
      tipo,
      minerales,                                              // ej. ['ORO','PLATA','COBRE']
      mineralesLabels: minerales.map(m => MINERAL_LABELS[m] || m), // etiquetas legibles para la UI
      obs: obs || '',
      precio: typeof precio === 'number' ? precio : this.calcularPrecio(tipo),
      estado: ESTADOS[0], // Pendiente de Pago
      fechaCreacion: new Date().toISOString(),
      fechaPago: null,
      metodoPago: null,
      comprobante: null, // dataURL de la captura subida
      resultado: null,
    };
    samples.push(sample);
    this.saveAllSamples(samples);
    return sample;
  },

  marcarPagado(sampleId, metodo, comprobanteDataUrl){
    const samples = this.getAllSamples();
    const idx = samples.findIndex(s => s.id === sampleId);
    if(idx === -1) return null;
    samples[idx].estado = ESTADOS[1]; // Pagado - En Cola
    samples[idx].fechaPago = new Date().toISOString();
    samples[idx].metodoPago = metodo;
    samples[idx].comprobante = comprobanteDataUrl || null;
    this.saveAllSamples(samples);
    return samples[idx];
  },

  avanzarEstado(sampleId){
    const samples = this.getAllSamples();
    const idx = samples.findIndex(s => s.id === sampleId);
    if(idx === -1) return null;
    const current = ESTADOS.indexOf(samples[idx].estado);
    if(current === -1 || current >= ESTADOS.length - 1) return samples[idx];
    samples[idx].estado = ESTADOS[current + 1];
    if(samples[idx].estado === 'Análisis Terminado' && !samples[idx].resultado){
      samples[idx].resultado = this._generarResultadoDemo(samples[idx]);
    }
    this.saveAllSamples(samples);
    return samples[idx];
  },

  _generarResultadoDemo(sample){
    // Generadores de ley/valor demo por clave canónica de mineral.
    const generadores = {
      ORO: () => (Math.random()*8 + 1).toFixed(2) + ' g/t',
      PLATA: () => (Math.random()*120 + 10).toFixed(1) + ' g/t',
      COBRE_TOTAL: () => (Math.random()*3 + 0.2).toFixed(2) + ' %',
      COBRE_SOLUBLE: () => (Math.random()*2.5 + 0.1).toFixed(2) + ' %',
      PLOMO_TOTAL: () => (Math.random()*2 + 0.1).toFixed(2) + ' %',
      PLOMO_SOLUBLE: () => (Math.random()*1.5 + 0.1).toFixed(2) + ' %',
      ZINC_TOTAL: () => (Math.random()*4 + 0.2).toFixed(2) + ' %',
      ZINC_SOLUBLE: () => (Math.random()*3 + 0.2).toFixed(2) + ' %',
      FIERRO: () => (Math.random()*15 + 2).toFixed(2) + ' %',
      ARSENICO: () => (Math.random()*1.5 + 0.1).toFixed(2) + ' %',
      ANTIMONIO: () => (Math.random()*1.5 + 0.1).toFixed(2) + ' %',
      HUMEDAD: () => (Math.random()*5 + 0.5).toFixed(2) + ' %',
      PH: () => (Math.random()*4 + 5).toFixed(1),
      CONDUCTIVIDAD: () => (Math.random()*800 + 200).toFixed(0) + ' µS/cm',
      CARBON_ACTIVADO: () => (Math.random()*20 + 60).toFixed(1) + ' % C fijo',
    };
    const fallback = () => (Math.random()*10).toFixed(2) + ' (ver informe PDF)';

    // Un resultado (ley) por cada mineral que el cliente seleccionó.
    const leyes = (sample.minerales || []).map(clave => ({
      mineral: clave,
      label: MINERAL_LABELS[clave] || clave,
      valor: (generadores[clave] || fallback)(),
    }));

    return {
      leyes,
      metodo: sample.tipo === 'Sulfuro' ? 'Fire Assay + AAS' : 'Digestión ácida + AAS',
      fechaEmision: new Date().toISOString(),
      laboratorista: 'Lab. LabTech Minero - Trujillo',
    };
  },

  /* auto-progresión de estados para simular el flujo del laboratorio */
  autoProgresarPendientes(){
    const samples = this.getAllSamples();
    let changed = false;
    samples.forEach(s => {
      if(s.estado === 'Pendiente de Pago' || s.estado === 'Resultados Enviados') return;
      if(Math.random() < 0.35){
        const idx = ESTADOS.indexOf(s.estado);
        if(idx < ESTADOS.length - 1){
          s.estado = ESTADOS[idx + 1];
          if(s.estado === 'Análisis Terminado' && !s.resultado){
            s.resultado = this._generarResultadoDemo(s);
          }
          changed = true;
        }
      }
    });
    if(changed) this.saveAllSamples(samples);
    return changed;
  },
};
