// Trang quản trị: chuyển mục theo đường dẫn /admin/<mục>, tự cập nhật khi có thao tác mới.
import { $, $$, api, esc, loadStations, toast } from './core.js';
import { SEC_KIND, charity, logs, money, overview, security, transactions } from './reports.js';
import { atm } from './atm.js';
import { users } from './users.js';
import { settings, shops } from './shops.js';

const PAGES = { '': overview, atm, 'nguoi-dung': users, 'rut-nap': money, 'tu-thien': charity, 'an-ninh': security, 'nhat-ky': logs,
  'giao-dich': transactions, voucher: shops, 'cai-dat': settings };
const NEEDS = { atm: async () => { const [provinces, areas] = await Promise.all([api('provinces'), api('areas')]); return { provinces, areas }; }, 'nhat-ky': async () => ({ actions: await api('logs/actions') }) };
const view = $('#view');
let page = null, turn = 0, seen = null;

async function show() {
  const mine = ++turn, [key = '', sub] = location.pathname.replace(/^\/admin\/?/, '').split('/');
  page?.close?.(); page = null;
  $('#dlg').close();
  $$('.side a').forEach((a) => (a.dataset.key === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const cur = $('.side a[aria-current]');
  if (cur) cur.parentElement.scrollLeft = cur.offsetLeft - 40;
  document.title = `${cur?.dataset.name || 'Admin'} – PEACE Admin`;
  const el = document.createElement('div');
  el.className = 'page';
  try {
    const [stations, extra] = await Promise.all([loadStations(), NEEDS[key]?.()]);
    if (mine !== turn) return;
    view.replaceChildren(el);
    page = (PAGES[key] || overview)(el, { stations, sub, go, ...extra });
  } catch (e) {
    if (mine === turn) view.innerHTML = `<p class="err">${esc(e.message)}</p>`;
  }
}
function go(path) { history.pushState({}, '', '/admin' + (path ? '/' + path : '')); scrollTo(0, 0); show(); }
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-nav]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  go(a.getAttribute('href').replace(/^\/admin\/?/, ''));
});
addEventListener('popstate', show);

// ------------------------------------------------------------------ tự cập nhật: hỏi số thứ tự nhật ký mới nhất, đổi thì tải lại
function badge(n) { const b = $('#sec-badge'); b.hidden = !n; b.textContent = n; b.setAttribute('aria-label', `${n} sự cố chưa xem`); }
function live(on) { const e = $('#live'); e.classList.toggle('on', on); e.textContent = on ? 'Tự cập nhật' : 'Mất kết nối'; }
let busy = false;
async function pulse() {
  if (document.hidden || busy) return;
  busy = true;
  try {
    const p = await api('pulse'), key = `${p.log}/${p.security_new}`;
    live(true); badge(p.security_new);
    if (seen !== null && seen !== key) page?.refresh?.();
    seen = key;
  } catch { live(false); }
  busy = false;
}
setInterval(pulse, 4000);
document.addEventListener('visibilitychange', pulse);
const socket = window.io?.({ transports: ['websocket', 'polling'], query: { role: 'admin' } });
let t;
const soon = () => { clearTimeout(t); t = setTimeout(() => { page?.refresh?.(); pulse(); }, 500); };
socket?.on('admin:update', soon);
socket?.on('admin:security', (ev) => {        // sự cố an ninh: báo ngay, có tiếng
  toast(`Nghi vấn ở ${ev.station_code || `trạm ${ev.station_id}`}: ${SEC_KIND[ev.kind] || ev.kind}`, true);
  soon();
  try {
    const a = new AudioContext(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = 880; g.gain.value = 0.08; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.25);
  } catch { /* trình duyệt chặn âm thanh */ }
});
show(); pulse();
