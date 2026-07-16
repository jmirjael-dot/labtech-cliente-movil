/* =========================================================
   LABTECH CLIENTE MÓVIL — APP (router + vistas + interacciones)
   ========================================================= */

const App = {
  currentUser: null,
  goldPrice: 2380.50,
  goldHistory: [],
  pendingPaymentSample: null,
  selectedPayMethod: 'yape',
  comprobanteFile: null,
  detalleSampleId: null,

  /* ---------------- arranque ---------------- */
  async boot(){
    // Paso 0: decidir qué pantalla mostrar. Esto SIEMPRE debe ejecutarse
    // y ocultar el splash, pase lo que pase — por eso va envuelto en su
    // propio try/catch con un fallback explícito.
    try{
      this.currentUser = Api.getCurrentUser();
    }catch(e){
      console.error('[App.boot] No se pudo leer la sesión, se continúa sin usuario:', e);
      this.currentUser = null;
    }
    document.getElementById('view-splash').classList.add('hidden');

    if(!this.currentUser){
      document.getElementById('view-auth').classList.remove('hidden');
      document.getElementById('view-auth').classList.add('flex');
      document.getElementById('view-app').classList.add('hidden');
      return;
    }

    document.getElementById('view-auth').classList.add('hidden');
    document.getElementById('view-app').classList.remove('hidden');
    document.getElementById('view-app').classList.add('flex');

    // Paso 1: funcionalidad CRÍTICA (nav, formularios, sheets, routing).
    // Si boot() se llama más de una vez (ej. tras login sin recargar la
    // página) esto evita duplicar listeners en los mismos botones/forms.
    if(!this._criticalBound){
      this._criticalBound = true;
      this.renderUserChrome();
      this.bindNav();
      this.bindSampleForm();
      this.bindPaymentSheet();
      this.bindDetalleSheet();
      this.bindLogout();
      window.addEventListener('hashchange', () => this.route(location.hash.replace('#','')));
    }else{
      this.renderUserChrome();
    }

    // Paso 2: funcionalidad DECORATIVA (ticker de oro, simulación de
    // laboratorio). Cada una aislada: si una falla (ej. un navegador sin
    // soporte de <canvas>), NO debe tumbar la navegación ni el formulario.
    try{ this.startGoldTicker(); }
    catch(e){ console.error('[App.boot] No se pudo iniciar el ticker de oro:', e); }

    try{ this.startLabSimulation(); }
    catch(e){ console.error('[App.boot] No se pudo iniciar la simulación de laboratorio:', e); }

    // Paso 3: pintar la ruta actual. Esto es lo que realmente "muestra"
    // Nueva Muestra / Mis Muestras / etc., así que va al final, garantizado.
    try{
      await this.route(location.hash.replace('#','') || 'home');
    }catch(e){
      console.error('[App.boot] Error al renderizar la ruta inicial:', e);
      this.toast('Ocurrió un problema al cargar esta sección. Intenta recargar la app.', 'error');
    }
  },

  /** Busca una muestra en el último listado obtenido del backend (evita refetch en cada clic). */
  findSampleById(id){
    return (this._allSamples || []).find(s => s.id === id) || null;
  },

  renderUserChrome(){
    const u = this.currentUser;
    const initials = u.nombre.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
    document.getElementById('user-avatar').textContent = initials;
    document.getElementById('welcome-name').textContent = `Hola, ${u.nombre.split(' ')[0]}`;

    document.getElementById('ms-cliente-nombre').value = u.nombre;
    document.getElementById('ms-cliente-doc').value = u.documento;
    document.getElementById('ms-cliente-tel').value = u.telefono;

    document.getElementById('perfil-avatar').textContent = initials;
    document.getElementById('perfil-nombre').textContent = u.nombre;
    document.getElementById('perfil-email').textContent = u.email;
    document.getElementById('perfil-doc').textContent = u.documento;
    document.getElementById('perfil-tel').textContent = u.telefono;
    document.getElementById('perfil-fecha').textContent = this.formatDate(u.creado);
  },

  bindLogout(){
    document.getElementById('btn-logout').addEventListener('click', async () => {
      await Auth.logout();
      location.hash = '';
      location.reload();
    });
  },

  /* ---------------- router ---------------- */
  bindNav(){
    document.querySelectorAll('[data-route]').forEach(btn => {
      btn.addEventListener('click', () => { location.hash = btn.dataset.route; });
    });
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => { location.hash = btn.dataset.nav; });
    });
  },

  routeMeta: {
    'home':           { title:'Inicio' },
    'nueva-muestra':  { title:'Nueva Muestra' },
    'muestras':       { title:'Mis Muestras' },
    'pagos':          { title:'Pagos' },
    'resultados':     { title:'Resultados' },
    'perfil':         { title:'Mi Cuenta' },
  },

  async route(name){
    if(!this.routeMeta[name]) name = 'home';

    document.querySelectorAll('.route-panel').forEach(p => {
      p.classList.toggle('hidden', p.dataset.panel !== name);
    });
    document.querySelectorAll('.bn-item, .bn-fab').forEach(b => {
      b.classList.toggle('is-active', b.dataset.route === name);
    });
    document.getElementById('topbar-title').textContent = this.routeMeta[name].title;
    document.getElementById('app-content').scrollTop = 0;

    try{
      if(name === 'home') await this.renderHome();
      if(name === 'nueva-muestra') this.renderNuevaMuestra();
      if(name === 'muestras') await this.renderMuestras();
      if(name === 'pagos') await this.renderPagos();
      if(name === 'resultados') await this.renderResultados();
    }catch(e){
      console.error(`[App.route] Error cargando "${name}" desde el servidor:`, e);
      this.toast('No se pudo conectar con el servidor. Revisa tu conexión.', 'error');
    }
  },

  /* ---------------- precio del oro (simulado en tiempo real) ---------------- */
  startGoldTicker(){
    for(let i=0;i<24;i++) this.goldHistory.push(this.goldPrice);
    this.tickGold();
    setInterval(() => this.tickGold(), 4000);
  },

  tickGold(){
    const change = (Math.random() - 0.5) * 6;
    this.goldPrice = Math.max(1500, this.goldPrice + change);
    this.goldHistory.push(this.goldPrice);
    if(this.goldHistory.length > 24) this.goldHistory.shift();

    const priceEl = document.getElementById('gold-price');
    const deltaEl = document.getElementById('gold-delta');
    if(priceEl){
      priceEl.textContent = `$ ${this.goldPrice.toFixed(2)}`;
      const pct = (change / this.goldPrice) * 100;
      deltaEl.textContent = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
      deltaEl.classList.toggle('bg-ok/10', pct >= 0);
      deltaEl.classList.toggle('text-ok', pct >= 0);
      deltaEl.classList.toggle('bg-danger/10', pct < 0);
      deltaEl.classList.toggle('text-danger', pct < 0);
    }
    this.drawSpark();
  },

  drawSpark(){
    const canvas = document.getElementById('gold-spark');
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    if(!ctx) return; // canvas no soportado en este navegador/webview: se omite el gráfico, no la app entera
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0,0,w,h);
    const data = this.goldHistory;
    const min = Math.min(...data), max = Math.max(...data);
    ctx.beginPath();
    data.forEach((v,i) => {
      const x = (i/(data.length-1)) * w;
      const y = h - ((v-min)/(max-min || 1)) * h;
      i === 0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    });
    ctx.strokeStyle = '#e6c34a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  },

  /* ---------------- refresco periódico desde el backend real ---------------- */
  // Antes esto avanzaba estados al azar (simulación). Ahora simplemente
  // vuelve a pedir los datos reales cada cierto tiempo, para reflejar
  // cambios que haga el staff desde el Dashboard Ejecutivo sin recargar.
  startLabSimulation(){
    setInterval(() => {
      const current = location.hash.replace('#','') || 'home';
      // No interrumpas al cliente mientras está llenando el formulario de
      // Nueva Muestra: renderNuevaMuestra() hace form.reset(), y si el
      // refresco automático lo dispara a mitad de tipeo, borra todo lo
      // que ya había escrito. Esta pantalla no tiene datos "en vivo" que
      // necesiten refrescarse de todos modos.
      if(current === 'nueva-muestra') return;
      this.route(current);
    }, 20000);
  },

  /* ---------------- helpers ---------------- */
  formatDate(iso){
    return new Date(iso).toLocaleDateString('es-PE', { day:'2-digit', month:'short', year:'numeric' });
  },
  formatDateTime(iso){
    return new Date(iso).toLocaleString('es-PE', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
  },
  badgeClass(estado){
    const map = {
      'Pendiente de Pago':    'badge-pendiente',
      'Pagado - En Cola':     'badge-cola',
      'En Laboratorio':       'badge-laboratorio',
      'En Análisis':          'badge-analisis',
      'Control de Calidad':   'badge-calidad',
      'Análisis Terminado':   'badge-terminado',
      'Resultados Enviados':  'badge-enviado',
    };
    return map[estado] || '';
  },
  badgeHTML(estado){
    return `<span class="badge ${this.badgeClass(estado)}">${estado}</span>`;
  },
  /** Igual que badgeHTML(sample.estado), pero muestra "Validando Pago" si ya subió comprobante. */
  sampleBadgeHTML(sample){
    if(sample.pagoEnRevision){
      return `<span class="badge badge-validando">Validando Pago</span>`;
    }
    return this.badgeHTML(sample.estado);
  },
  progressPct(estado){
    const idx = ESTADOS.indexOf(estado);
    return Math.round(((idx+1) / ESTADOS.length) * 100);
  },

  /* ---------------- HOME ---------------- */
  async renderHome(){
    const samples = await Api.getSamplesByUser();
    this._allSamples = samples;
    document.getElementById('qc-total').textContent = samples.length;
    document.getElementById('qc-pendientes').textContent = samples.filter(s => s.estado === 'Pendiente de Pago').length;

    const wrap = document.getElementById('home-recientes');
    wrap.innerHTML = '';
    if(samples.length === 0){
      wrap.innerHTML = `<p class="empty-state">Aún no registras muestras.</p>`;
    }else{
      samples.slice(0,4).forEach(s => {
        const div = document.createElement('div');
        div.className = 'mini-item';
        div.innerHTML = `
          <div class="mi-left">
            <strong>${s.codigo}</strong>
            <span>${this.mineralesResumen(s)} · ${this.formatDate(s.fechaCreacion)}</span>
          </div>
          ${this.sampleBadgeHTML(s)}
        `;
        div.addEventListener('click', () => this.openDetalle(s.id));
        wrap.appendChild(div);
      });
    }
    this.drawSpark();
  },

  /* ---------------- NUEVA MUESTRA ---------------- */
  renderNuevaMuestra(){
    document.getElementById('form-muestra').reset();
    this.renderUserChrome();
    this.renderMineralChips();
    this.updatePrecioPreview();
  },

  bindSampleForm(){
    // Recalcula el precio en vivo cada vez que cambia el tipo de mineral
    // o la selección múltiple de minerales a analizar.
    document.getElementById('ms-tipo').addEventListener('change', () => this.updatePrecioPreview());
    document.getElementById('ms-minerales').addEventListener('change', () => {
      this.renderMineralChips();
      this.updatePrecioPreview();
    });

    document.getElementById('form-muestra').addEventListener('submit', async (e) => {
      e.preventDefault();
      const tipo = document.getElementById('ms-tipo').value;
      const minerales = this.getMineralesSeleccionados();
      const codigo = document.getElementById('ms-codigo').value.trim();
      const errorEl = document.getElementById('ms-error');
      errorEl.textContent = '';

      if(!tipo || minerales.length === 0 || !codigo){
        errorEl.textContent = 'Completa el tipo de mineral, selecciona al menos un análisis y escribe la descripción.';
        return;
      }

      // El precio ya NO se calcula en el navegador: el backend lo calcula
      // automáticamente según el tipo de mineral (Óxido/Sulfuro) al guardar
      // la muestra, para que el cobro real coincida siempre con el servidor.
      const mineralesLabelsElegidos = minerales.map(m => MINERAL_LABELS[m] || m);
      const submitBtn = e.target.querySelector('button[type="submit"]');
      if(submitBtn) submitBtn.disabled = true;

      try{
        const sample = await Api.createSample({
          tipoLabel: tipo,
          mineralesCombo: minerales,
          codigo,
          mineralesLabelsElegidos,
        });
        this.toast(`Muestra ${sample.codigo} registrada. Precio: S/ ${sample.precio.toFixed(2)}`, 'ok');
        this.openPagoSheet(sample);
      }catch(err){
        errorEl.textContent = err.message || 'No se pudo registrar la muestra. Intenta de nuevo.';
      }finally{
        if(submitBtn) submitBtn.disabled = false;
      }
    });
  },

  /** Lee las <option> seleccionadas del select múltiple y devuelve sus claves canónicas (data-combo). */
  getMineralesSeleccionados(){
    const select = document.getElementById('ms-minerales');
    return Array.from(select.selectedOptions).map(opt => opt.dataset.combo || opt.value);
  },

  /** Chips visuales debajo del select nativo, con opción de quitar un mineral sin reabrir el select. */
  renderMineralChips(){
    const select = document.getElementById('ms-minerales');
    const wrap = document.getElementById('ms-minerales-chips');
    const seleccionadas = Array.from(select.selectedOptions);

    wrap.innerHTML = seleccionadas.map(opt => `
      <span class="mineral-chip">
        ${opt.textContent}
        <button type="button" data-remove="${opt.value}" aria-label="Quitar ${opt.textContent}">✕</button>
      </span>
    `).join('');

    wrap.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const option = Array.from(select.options).find(o => o.value === btn.dataset.remove);
        if(option) option.selected = false;
        this.renderMineralChips();
        this.updatePrecioPreview();
      });
    });
  },

  /**
   * Calcula el precio de una muestra según:
   *  - Precio base: S/60.00
   *  - Recargo por Sulfuro: +S/15.00
   *  - Combos especiales (Oro+Plata+Cobre, +Arsénico, +Antimonio, o +Plomo+Zinc)
   *    Si la selección cumple varios combos a la vez, se aplica el de mayor valor.
   * @param {string} tipoMineral - 'Óxido' | 'Sulfuro'
   * @param {string[]} mineralesSeleccionados - claves canónicas, ej. ['ORO','PLATA','COBRE']
   * @returns {{ total:number, base:number, recargo:number, combo:object|null }}
   */
  calcularPrecio(tipoMineral, mineralesSeleccionados){
    if(!mineralesSeleccionados || mineralesSeleccionados.length === 0){
      return { total: 0, base: 0, recargo: 0, combo: null };
    }

    // COMBOS está ordenado de mayor a menor precio (ver js/data.js). Como cada
    // combo contiene los elementos del siguiente, el primer match recorriendo
    // en este orden es, por construcción, el de mayor valor.
    const combo = COMBOS.find(c => c.elementos.every(el => mineralesSeleccionados.includes(el))) || null;

    const base = combo ? combo.precio : PRECIO_BASE;
    const recargo = tipoMineral === 'Sulfuro' ? RECARGO_SULFURO : 0;

    return { total: base + recargo, base, recargo, combo };
  },

  /** Actualiza en vivo el precio mostrado y su detalle (combo aplicado / cantidad de análisis). */
  updatePrecioPreview(){
    const tipo = document.getElementById('ms-tipo').value;
    const minerales = this.getMineralesSeleccionados();
    const { total, combo, recargo } = this.calcularPrecio(tipo, minerales);

    document.getElementById('ms-precio').textContent = `S/ ${total.toFixed(2)}`;

    const detalleEl = document.getElementById('ms-precio-detalle');
    if(minerales.length === 0){
      detalleEl.textContent = 'Selecciona el tipo de mineral y al menos un análisis.';
    }else if(combo){
      detalleEl.textContent = `Combo aplicado: ${combo.nombre} (S/ ${combo.precio.toFixed(2)})` + (recargo ? ` + S/${recargo.toFixed(2)} por Sulfuro` : '');
    }else{
      detalleEl.textContent = `Tarifa base S/${PRECIO_BASE.toFixed(2)}` + (recargo ? ` + S/${recargo.toFixed(2)} por Sulfuro` : '') + ` · ${minerales.length} análisis seleccionado${minerales.length > 1 ? 's' : ''}`;
    }
  },

  /** Texto legible de los minerales de una muestra, con fallback para datos antiguos. */
  mineralesResumen(sample){
    if(sample.mineralesLabels && sample.mineralesLabels.length) return sample.mineralesLabels.join(', ');
    return sample.mineral || '—';
  },

  /* ---------------- MIS MUESTRAS ---------------- */
  async renderMuestras(){
    const samples = await Api.getSamplesByUser();
    this._allSamples = samples;
    const wrap = document.getElementById('lista-muestras');
    const empty = document.getElementById('muestras-empty');
    wrap.innerHTML = '';

    if(samples.length === 0){ empty.classList.remove('hidden'); return; }
    empty.classList.add('hidden');

    samples.forEach(s => {
      const card = document.createElement('div');
      card.className = 'sample-card';
      card.innerHTML = `
        <div class="sc-top">
          <div>
            <p class="sc-code">${s.codigo}</p>
            <p class="sc-mineral">${this.mineralesResumen(s)} · ${s.tipo} · ${this.formatDate(s.fechaCreacion)}</p>
          </div>
          ${this.sampleBadgeHTML(s)}
        </div>
        <div class="sc-progress"><div class="sc-progress-fill" style="width:${this.progressPct(s.estado)}%"></div></div>
        <div class="sc-bottom">
          <span class="sc-price">S/ ${s.precio.toFixed(2)}</span>
          <div class="flex gap-2">
            ${s.estado === 'Pendiente de Pago' && !s.pagoEnRevision ? `<button class="text-xs text-red-400/80 hover:text-red-400 px-2" data-delete="${s.id}">Eliminar</button>` : ''}
            ${s.estado === 'Pendiente de Pago'
              ? (s.pagoEnRevision
                  ? `<span class="text-xs text-blue-300">Comprobante enviado</span>`
                  : `<button class="btn-gold px-4 py-2 text-xs" data-pay="${s.id}">Pagar ahora</button>`)
              : `<button class="text-xs font-semibold text-gold-bright" data-detail="${s.id}">Ver seguimiento →</button>`}
          </div>
        </div>
      `;
      wrap.appendChild(card);
    });

    wrap.querySelectorAll('[data-pay]').forEach(btn => {
      btn.addEventListener('click', () => this.openPagoSheet(this.findSampleById(btn.dataset.pay)));
    });
    wrap.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); this.confirmDeleteSample(btn.dataset.delete); });
    });
    wrap.querySelectorAll('[data-detail]').forEach(btn => {
      btn.addEventListener('click', () => this.openDetalle(btn.dataset.detail));
    });
    wrap.querySelectorAll('.sample-card').forEach((card, i) => {
      card.addEventListener('click', (e) => {
        if(e.target.closest('button')) return;
        this.openDetalle(samples[i].id);
      });
    });
  },

  /* ---------------- PAGOS ---------------- */
  async renderPagos(){
    const samples = await Api.getSamplesByUser();
    this._allSamples = samples;
    const pendientes = samples.filter(s => s.estado === 'Pendiente de Pago');
    const wrap = document.getElementById('pagos-pendientes-list');
    const empty = document.getElementById('pagos-empty');
    wrap.innerHTML = '';

    if(pendientes.length === 0){ empty.classList.remove('hidden'); return; }
    empty.classList.add('hidden');

    pendientes.forEach(s => {
      const card = document.createElement('div');
      card.className = 'sample-card';
      card.innerHTML = `
        <div class="sc-top">
          <div>
            <p class="sc-code">${s.codigo}</p>
            <p class="sc-mineral">${this.mineralesResumen(s)} · ${this.formatDate(s.fechaCreacion)}</p>
          </div>
          ${this.sampleBadgeHTML(s)}
        </div>
        <div class="sc-bottom">
          <span class="sc-price">S/ ${s.precio.toFixed(2)}</span>
          <div class="flex gap-2 items-center">
            ${!s.pagoEnRevision ? `<button class="text-xs text-red-400/80 hover:text-red-400 px-2" data-delete="${s.id}">Eliminar</button>` : ''}
            ${s.pagoEnRevision
              ? `<span class="text-xs text-blue-300">Validando pago…</span>`
              : `<button class="btn-gold px-4 py-2 text-xs" data-pay="${s.id}">Pagar ahora</button>`}
          </div>
        </div>
      `;
      wrap.appendChild(card);
    });
    wrap.querySelectorAll('[data-pay]').forEach(btn => {
      btn.addEventListener('click', () => this.openPagoSheet(this.findSampleById(btn.dataset.pay)));
    });
    wrap.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => this.confirmDeleteSample(btn.dataset.delete));
    });
  },

  /** Confirma y elimina una muestra (solo funciona si aún no tiene pago/comprobante). */
  async confirmDeleteSample(sampleId){
    const sample = this.findSampleById(sampleId);
    const nombre = sample ? sample.codigo : 'esta muestra';
    if(!confirm(`¿Eliminar ${nombre}? Esta acción no se puede deshacer.`)) return;
    try{
      await Api.deleteSample(sampleId);
      this.toast(`${nombre} eliminada.`, 'ok');
      this.route(location.hash.replace('#','') || 'home');
    }catch(e){
      this.toast(e.message || 'No se pudo eliminar la muestra.', 'error');
    }
  },
  async renderResultados(){
    const all = await Api.getSamplesByUser();
    this._allSamples = all;
    const samples = all.filter(s => ['Análisis Terminado','Resultados Enviados'].includes(s.estado));
    const wrap = document.getElementById('resultados-list');
    const empty = document.getElementById('resultados-empty');
    wrap.innerHTML = '';

    if(samples.length === 0){ empty.classList.remove('hidden'); return; }
    empty.classList.add('hidden');

    samples.forEach(s => {
      const r = s.resultado || {};
      const leyesHTML = (r.leyes || []).map(l => `
        <div class="flex justify-between"><span class="text-white/40">${l.label}</span><strong class="text-gold-bright">${l.valor}</strong></div>
      `).join('');

      const card = document.createElement('div');
      card.className = 'sample-card';
      card.innerHTML = `
        <div class="sc-top">
          <div>
            <p class="sc-code">${s.codigo}</p>
            <p class="sc-mineral">${this.mineralesResumen(s)} · ${s.tipo}</p>
          </div>
          ${this.sampleBadgeHTML(s)}
        </div>
        <div class="rounded-xl bg-gold/8 border border-gold/20 p-3 flex flex-col gap-1.5 text-xs">
          ${leyesHTML || '<div class="text-white/40">Sin resultados detallados</div>'}
          <div class="flex justify-between border-t border-white/5 pt-1.5 mt-0.5"><span class="text-white/40">Método</span><span>${r.metodo || '—'}</span></div>
          <div class="flex justify-between"><span class="text-white/40">Emitido</span><span>${r.fechaEmision ? this.formatDate(r.fechaEmision) : '—'}</span></div>
        </div>
        ${(s.boletaUrl || s.reportePdfUrl) ? `
        <div class="flex gap-2 mt-2">
          ${s.reportePdfUrl ? `<a href="${s.reportePdfUrl}" target="_blank" class="flex-1 text-center text-[11px] font-semibold text-gold-bright underline py-1">📄 Reporte PDF</a>` : ''}
          ${s.boletaUrl ? `<a href="${s.boletaUrl}" target="_blank" class="flex-1 text-center text-[11px] font-semibold text-gold-bright underline py-1">🧾 Boleta PDF</a>` : ''}
        </div>` : ''}
      `;
      wrap.appendChild(card);
    });
  },

  /* ---------------- SHEET: PAGO ---------------- */
  bindPaymentSheet(){
    document.querySelectorAll('.pay-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.pay-tab').forEach(t => t.classList.remove('is-active'));
        tab.classList.add('is-active');
        this.selectedPayMethod = tab.dataset.method;
        document.getElementById('pay-panel-yape').classList.toggle('hidden', this.selectedPayMethod !== 'yape');
        document.getElementById('pay-panel-bcp').classList.toggle('hidden', this.selectedPayMethod !== 'bcp');
      });
    });

    document.getElementById('pago-comprobante').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if(!file) return;
      this.comprobanteFile = file; // el archivo real que se sube al backend
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById('comprobante-img').src = reader.result; // solo para la vista previa
        document.getElementById('comprobante-preview').classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('pago-cancelar').addEventListener('click', () => this.closePagoSheet());

    document.getElementById('pago-confirmar').addEventListener('click', async () => {
      const errorEl = document.getElementById('pago-error');
      errorEl.textContent = '';
      if(!this.comprobanteFile){
        errorEl.textContent = 'Sube la captura de tu pago para continuar.';
        return;
      }

      const btn = document.getElementById('pago-confirmar');
      btn.disabled = true;
      const codigo = this.pendingPaymentSample.codigo;
      const sampleId = this.pendingPaymentSample.id;

      try{
        // 1) Crea el registro de pago en el estado correspondiente (Yape/BCP)
        await Api.initiatePayment(sampleId, this.selectedPayMethod);
        // 2) Sube la captura/voucher real al backend
        await Api.uploadComprobante(sampleId, this.comprobanteFile);

        this.closePagoSheet();
        this.toast(`Comprobante enviado para ${codigo}. Nuestro equipo lo validará y avanzará tu muestra.`, 'ok');
        this.route(location.hash.replace('#','') || 'home');
      }catch(err){
        errorEl.textContent = err.message || 'No se pudo procesar el pago. Intenta de nuevo.';
      }finally{
        btn.disabled = false;
      }
    });
  },

  openPagoSheet(sample){
    if(!sample) return;
    this.pendingPaymentSample = sample;
    this.comprobanteFile = null;
    document.getElementById('pago-codigo').textContent = sample.codigo;
    document.getElementById('pago-total').textContent = `S/ ${sample.precio.toFixed(2)}`;
    document.getElementById('pago-comprobante').value = '';
    document.getElementById('comprobante-preview').classList.add('hidden');
    document.getElementById('pago-error').textContent = '';
    document.getElementById('sheet-pago').classList.remove('hidden');
    document.getElementById('sheet-pago').classList.add('flex');
  },

  closePagoSheet(){
    document.getElementById('sheet-pago').classList.add('hidden');
    document.getElementById('sheet-pago').classList.remove('flex');
    this.pendingPaymentSample = null;
  },

  /* ---------------- SHEET: DETALLE / SEGUIMIENTO ---------------- */
  bindDetalleSheet(){
    document.getElementById('detalle-cerrar').addEventListener('click', () => this.closeDetalle());
  },

  async openDetalle(sampleId){
    let sample = this.findSampleById(sampleId);
    if(!sample){
      try{ sample = await Api.getSampleById(sampleId); }
      catch(e){ this.toast('No se pudo cargar el detalle de la muestra.', 'error'); return; }
    }
    if(!sample) return;
    this.detalleSampleId = sampleId;

    document.getElementById('detalle-codigo').textContent = sample.codigo;
    document.getElementById('detalle-meta').textContent = `${this.mineralesResumen(sample)} · ${sample.tipo} · S/ ${sample.precio.toFixed(2)}`;

    const currentIdx = ESTADOS.indexOf(sample.estado);
    const stepsWrap = document.getElementById('detalle-steps');
    stepsWrap.innerHTML = '';
    ESTADOS.forEach((estado, i) => {
      const done = i < currentIdx;
      const current = i === currentIdx;
      const row = document.createElement('div');
      row.className = `step-row ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`;
      row.innerHTML = `
        <div class="step-marker">
          <div class="step-dot">${done ? '✓' : i+1}</div>
          <div class="step-line"></div>
        </div>
        <div class="step-body">
          <p class="step-title">${estado}</p>
          <p class="step-time">${current ? 'En curso' : (done ? 'Completado' : 'Pendiente')}</p>
        </div>
      `;
      stepsWrap.appendChild(row);
    });

    const resultBox = document.getElementById('detalle-resultado');
    if(sample.resultado){
      resultBox.classList.remove('hidden');
      const leyesHTML = (sample.resultado.leyes || []).map(l => `
        <div class="flex justify-between text-xs mb-1.5"><span class="text-white/40">${l.label}</span><strong class="text-gold-bright">${l.valor}</strong></div>
      `).join('');
      const docsHTML = (sample.boletaUrl || sample.reportePdfUrl) ? `
        <div class="flex gap-2 mt-2 pt-2 border-t border-white/5">
          ${sample.reportePdfUrl ? `<a href="${sample.reportePdfUrl}" target="_blank" class="flex-1 text-center text-[11px] font-semibold text-gold-bright underline py-1">📄 Reporte PDF</a>` : ''}
          ${sample.boletaUrl ? `<a href="${sample.boletaUrl}" target="_blank" class="flex-1 text-center text-[11px] font-semibold text-gold-bright underline py-1">🧾 Boleta PDF</a>` : ''}
        </div>` : '';
      resultBox.innerHTML = `
        <p class="text-[11px] uppercase tracking-widest text-gold-dim font-bold mb-2">Resultado</p>
        ${leyesHTML}
        <div class="flex justify-between text-xs mt-1"><span class="text-white/40">Método</span><span>${sample.resultado.metodo}</span></div>
        ${docsHTML}
      `;
    }else{
      resultBox.classList.add('hidden');
    }

    document.getElementById('sheet-detalle').classList.remove('hidden');
    document.getElementById('sheet-detalle').classList.add('flex');
  },

  closeDetalle(){
    document.getElementById('sheet-detalle').classList.add('hidden');
    document.getElementById('sheet-detalle').classList.remove('flex');
  },

  /* ---------------- toasts ---------------- */
  toast(msg, type='ok'){
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  },
};

document.addEventListener('DOMContentLoaded', () => {
  // Red de seguridad: si algo inesperado revienta antes de que App.boot()
  // llegue a ejecutarse, esto garantiza que el splash NO se quede pegado
  // para siempre — se fuerza a ocultarlo y se muestra el login.
  const forzarSalidaDelSplash = () => {
    const splash = document.getElementById('view-splash');
    const auth = document.getElementById('view-auth');
    if(splash && !splash.classList.contains('hidden')){
      console.error('[LabTech] La app tardó demasiado en arrancar; se fuerza la salida del splash.');
      splash.classList.add('hidden');
      if(auth){ auth.classList.remove('hidden'); auth.classList.add('flex'); }
    }
  };
  const watchdog = setTimeout(forzarSalidaDelSplash, 5000);

  try{
    initAuthView();
  }catch(e){
    console.error('[LabTech] Error inicializando el login/registro:', e);
  }

  setTimeout(() => {
    try{
      App.boot();
    }catch(e){
      console.error('[LabTech] Error crítico en App.boot():', e);
      forzarSalidaDelSplash();
    }finally{
      clearTimeout(watchdog);
    }
  }, 550); // pequeña pausa para mostrar el splash
});

/* ---------------- registro del service worker (PWA) ---------------- */
if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // Si ya había un Service Worker activo (visita anterior) y ahora se
      // instala uno NUEVO (por un cambio en sw.js / CACHE_VERSION), en
      // cuanto ese nuevo SW tome el control recargamos una sola vez para
      // que la pestaña deje de correr JS viejo servido desde caché.
      // Esto es lo que evita que un fix como el de hoy se quede "invisible"
      // para alguien que ya tenía la app abierta/instalada antes del cambio.
      if(reg.waiting || reg.installing){
        let reloaded = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if(reloaded) return;
          reloaded = true;
          window.location.reload();
        });
      }
    }).catch(() => {
      /* silencioso: la app funciona igual sin SW, solo sin modo offline */
    });
  });
}