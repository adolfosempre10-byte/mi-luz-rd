/* Mi Luz RD — versión Pro (pago único con PayPal).
   Gratis: fotos del contador, estimado, comparación con la factura y "Mi factura calculada".
   Pro: los informes PDF para reclamar (factura, calculadora e historial).
   No hay servidor: la compra se guarda en el teléfono (y en la copia de seguridad de Ajustes). */
'use strict';

// ---------- CONFIGURACIÓN (cámbiela aquí) ----------
const PRO_CONFIG = {
  // Client ID "Live" de su app en developer.paypal.com (Apps & Credentials → Live). Es público: se puede poner aquí.
  // Mientras esté vacío, la app explica que los pagos todavía no están activos.
  paypalClientId: '',
  // Si no hay Client ID, se usa el botón clásico "Comprar ahora" de PayPal, que solo necesita el correo de la cuenta que recibe el dinero.
  paypalEmail: 'adolfosempre10@gmail.com',
  appUrl: 'https://adolfosempre10-byte.github.io/mi-luz-rd/',
  precio: '2.99',  // PayPal no cobra en pesos dominicanos: el precio va en dólares.
  moneda: 'USD',
  // Opcional: su número de WhatsApp con código de país, solo dígitos (ej. '18095551234'), para ayudar a quien tenga problemas al pagar.
  whatsapp: '',
};

const isPro = () => !!(state.settings && state.settings.pro);

// Antes de un informe para reclamar: si no es Pro, abre la ventana de compra y devuelve false.
async function requirePro() {
  if (isPro()) return true;
  openProDialog();
  return false;
}

// ---------- Ventana de compra ----------
let paypalLoading = null, paypalRendered = false;
function loadPaypal() {
  if (window.paypal) return Promise.resolve();
  if (paypalLoading) return paypalLoading;
  const qs = new URLSearchParams({
    'client-id': PRO_CONFIG.paypalClientId, currency: PRO_CONFIG.moneda, intent: 'capture',
    locale: 'es_XC', 'disable-funding': 'paylater,venmo',
  });
  paypalLoading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://www.paypal.com/sdk/js?' + qs;
    s.onload = () => res();
    s.onerror = () => { paypalLoading = null; s.remove(); rej(new Error('No se pudo abrir PayPal')); };
    document.head.appendChild(s);
  });
  return paypalLoading;
}

async function unlockPro(order) {
  state.settings.pro = { orderId: order.id, date: Date.now(), amount: PRO_CONFIG.precio, currency: PRO_CONFIG.moneda };
  await saveSettings();
  renderPro();
}

async function openProDialog() {
  const d = $('#dlgPro');
  $('#proPrice').textContent = `US$ ${PRO_CONFIG.precio}`;
  $('#proHelp').hidden = !PRO_CONFIG.whatsapp;
  renderPro();
  if (!d.open) d.showModal();
  if (isPro()) return;
  const st = $('#proStatus');
  if (!navigator.onLine) { st.textContent = 'Necesitas internet para pagar. Conéctate y vuelve a abrir esta ventana.'; return; }
  if (!PRO_CONFIG.paypalClientId) {
    if (!PRO_CONFIG.paypalEmail) { st.textContent = 'Los pagos todavía no están activos. Vuelve a intentarlo más adelante.'; return; }
    if (!paypalRendered) {
      $('#paypalButtons').innerHTML = '<button class="paypal-btn" id="btnPaypalClassic" type="button">Pagar con <b>PayPal</b> o tarjeta</button>';
      $('#btnPaypalClassic').addEventListener('click', payClassic);
      paypalRendered = true;
    }
    return;
  }
  if (paypalRendered) return;
  st.textContent = '⏳ Abriendo PayPal…';
  try {
    await loadPaypal();
    await window.paypal.Buttons({
      style: { layout: 'vertical', shape: 'pill', label: 'pay' },
      createOrder: (data, actions) => actions.order.create({
        purchase_units: [{ description: 'Mi Luz RD Pro (pago único)', amount: { currency_code: PRO_CONFIG.moneda, value: PRO_CONFIG.precio } }],
        application_context: { shipping_preference: 'NO_SHIPPING', brand_name: 'Mi Luz RD' },
      }),
      onApprove: async (data, actions) => {
        st.textContent = '⏳ Confirmando el pago…';
        const det = await actions.order.capture();
        if (det.status === 'COMPLETED') {
          await unlockPro(det);
          st.textContent = '';
        } else st.textContent = 'PayPal no confirmó el pago. No se te cobró. Inténtalo otra vez.';
      },
      onCancel: () => { st.textContent = 'Pago cancelado. No se te cobró nada.'; },
      onError: (err) => { console.error(err); st.textContent = 'Hubo un problema con PayPal. No se te cobró. Inténtalo otra vez.'; },
    }).render('#paypalButtons');
    paypalRendered = true;
    st.textContent = '';
  } catch (e) {
    console.error(e);
    st.textContent = 'No se pudo abrir PayPal. Revisa tu internet e inténtalo otra vez.';
  }
}

// ---------- Botón clásico "Comprar ahora" (solo con el correo de PayPal) ----------
// Antes de ir a PayPal se guarda un código al azar; PayPal devuelve a la app con ese código y la app se desbloquea.
async function payClassic() {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('');
  state.settings.proPending = { nonce, date: Date.now() };
  await saveSettings();
  const back = new URL(PRO_CONFIG.appUrl, location.href);
  const fields = {
    cmd: '_xclick', business: PRO_CONFIG.paypalEmail, item_name: 'Mi Luz RD Pro (pago único)', item_number: 'MILUZ-PRO',
    amount: PRO_CONFIG.precio, currency_code: PRO_CONFIG.moneda, no_shipping: '1', no_note: '1', lc: 'es', charset: 'utf-8',
    rm: '1', return: `${back.origin}${back.pathname}?pro=${nonce}`, cancel_return: `${back.origin}${back.pathname}?pro=cancelado`,
  };
  const f = document.createElement('form');
  f.method = 'POST'; f.action = 'https://www.paypal.com/cgi-bin/webscr';
  for (const [k, v] of Object.entries(fields)) { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); }
  document.body.appendChild(f);
  $('#proStatus').textContent = '⏳ Abriendo PayPal…';
  f.submit();
}

async function checkPaypalReturn() {
  const q = new URLSearchParams(location.search), v = q.get('pro');
  if (!v) return;
  history.replaceState(null, '', location.pathname);
  const pend = state.settings.proPending;
  if (v === 'cancelado') { openProDialog(); $('#proStatus').textContent = 'Pago cancelado. No se te cobró nada.'; return; }
  if (pend && pend.nonce === v) {
    delete state.settings.proPending;
    await unlockPro({ id: q.get('tx') || q.get('txn_id') || ('PayPal ' + new Date().toLocaleDateString('es-DO')) });
    openProDialog();
  }
}

function renderPro() {
  const pro = isPro(), p = state.settings.pro;
  document.body.classList.toggle('no-pro', !pro);
  $('#proBuy').hidden = pro;
  $('#proDone').hidden = !pro;
  $('#proCardStatus').innerHTML = pro
    ? `✅ Tienes <b>Mi Luz RD Pro</b> desde el ${fmtDate(p.date, { day: 'numeric', month: 'long', year: 'numeric' })}.<br><span class="hint">Comprobante de PayPal: ${esc(p.orderId || '—')}</span>`
    : `Medir, estimar y comparar con la factura es gratis. Los <b>informes PDF para reclamar</b> son Pro: pago único de <b>US$ ${PRO_CONFIG.precio}</b>.`;
  $('#btnProCard').hidden = pro;
}

function initPro() {
  $('#btnProCard').addEventListener('click', openProDialog);
  $('#btnProClose').addEventListener('click', () => $('#dlgPro').close());
  $('#btnProHelp').addEventListener('click', () => {
    const t = 'Hola, tengo un problema para pagar Mi Luz RD Pro.';
    window.open(`https://wa.me/${PRO_CONFIG.whatsapp}?text=${encodeURIComponent(t)}`, '_blank', 'noopener');
  });
  renderPro();
  checkPaypalReturn();
}
