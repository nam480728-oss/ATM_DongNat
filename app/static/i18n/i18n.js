// Chuyển toàn bộ giao diện Việt <-> Anh, không tải lại trang.
// Mã nguồn viết bằng tiếng Việt; từ điển en.js ghi câu tiếng Việt -> tiếng Anh ({} = chỗ chèn giá trị, {#} = chỗ chèn chỉ có số, {1} {2} = giá trị thứ mấy,
// {1~} = tên riêng, bỏ dấu). Mọi chữ hiện trên trang, thuộc tính (placeholder, title...) và chữ vẽ trong canvas (biển hiệu 3D)
// đều đi qua đây. Phải nạp trong <head>, sau en.js, trước mọi file JS khác.
// app/i18n.py làm đúng việc này ở server cho file CSV: sửa quy tắc thì sửa cả hai.
(function () {
  const KEY = 'peace.lang', DICT = window.I18N_EN || {};
  let lang = 'vi';
  try { lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'vi'; } catch (_) { /* không có localStorage */ }

  // ---------------------------------------------------------------- tra từ điển
  const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const exact = new Map(), patterns = [], phrases = [];
  for (const [vi, en] of Object.entries(DICT)) {
    if (/\{#?\}/.test(vi)) patterns.push({ en, n: vi.replace(/\{\}/g, '').trim().length,
      re: new RegExp('^' + vi.split(/(\{#?\})/).map((x) => (x === '{}' ? '([\\s\\S]*?)' : x === '{#}' ? '([\\d.,]+)' : reEsc(x))).join('') + '$') });
    else { exact.set(vi, en); if (vi.includes(' ') && vi.length > 6) phrases.push([vi, en]); }
  }
  patterns.sort((a, b) => b.n - a.n);
  phrases.sort((a, b) => b[0].length - a[0].length);

  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /** 1.900đ -> 1,900 VND; 14/12/2026 -> 14 Dec 2026; 1.234 -> 1,234; 0,5 -> 0.5 */
  const format = (s) => s
    .replace(/(^|[^\d.,])(\d{1,3}(?:\.\d{3})+)(?![\d]|\.\d)/g, (m, a, b) => (b[0] === '0' ? m : a + b.replace(/\./g, ',')))
    .replace(/(^|[^\d,.])(\d+),(\d{1,2})(?![\d,])/g, '$1$2.$3')
    .replace(/(\d)\s?đ(?![a-zà-ỹ])/gi, '$1 VND')
    .replace(/(\d)tr\b/g, '$1M')
    .replace(/(^|[^\d.,])1 (bottle|can|item|user|row|time|day|second|minute|donation|incident|visit)s\b/g, (m, a, w) => `${a}1 ${w}`)
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m, d, mo, y) => (MON[mo - 1] ? `${+d} ${MON[mo - 1]} ${y}` : m));

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const lookup = (s) => {
    if (exact.has(s)) return exact.get(s);
    if (exact.has(s + '.')) return exact.get(s + '.').replace(/\.$/, '');
    if (exact.has(low(s))) return cap(exact.get(low(s)));
    if (exact.has(cap(s))) return low(exact.get(cap(s)));
    return null;
  };
  const JOIN = /( · | – |\. |: |, )/;
  const SPLITS = [' · ', ' – ', ' | ', '. ', ': ', ', ', ' ('];
  /** trả về bản dịch, hoặc null khi không dịch được hết (loose: nhận cả bản dịch được một phần) */
  function full(s, depth, loose = false) {
    if (!s) return s;
    const hit = lookup(s);
    if (hit !== null) return hit;
    if (!/[a-zà-ỹđ]/i.test(s)) return s;
    if (depth > 6) return null;
    const fill = (p, m) => p.en.replace(/\{(\d)(~?)\}/g, (_, i, name) => tr(m[i] ?? '', depth + 1, !!name));
    const hits = [];
    for (const p of patterns) {                                           // 1. đúng một mẫu câu, giá trị chèn là chữ đơn giản
      const m = p.re.exec(s);
      if (!m) continue;
      if (!m.slice(1).some((x) => x && JOIN.test(x))) return fill(p, m);
      hits.push([p, m]);
    }
    let m = /^([\s\S]*?)(\s*[.,:;!?…)·]+)$/.exec(s);                        // 2. bỏ dấu câu ở cuối, số ở đầu, hoặc tách thành nhiều câu
    if (m && m[1]) { const a = full(m[1], depth + 1); if (a !== null) return a + m[2]; }
    m = /^([^a-zà-ỹđ]+)([\s\S]+)$/i.exec(s);
    if (m) { const a = full(m[2], depth + 1); if (a !== null) return m[1] + a; }
    let part = null;
    for (const sep of SPLITS) {
      const i = s.indexOf(sep);
      if (i < 0) continue;
      const left = s.slice(0, i), right = s.slice(i + sep.length);
      const colon = sep === ': ' && exact.get(left + ':');
      const a = colon ? colon.replace(/:$/, '') : full(left, depth + 1), b = full(right, depth + 1);
      if (a !== null && b !== null) return a + sep + b;
      if (a !== null || b !== null) part ??= (a ?? left) + sep + (b ?? tr(right, depth + 1));
    }
    if (!hits.length && !VI.test(s)) return s;                           // mã trạm, tên tiếng Anh...
    return hits.length ? fill(...hits[0]) : loose ? part : null;                         // 3. mẫu câu có giá trị chèn dài, hoặc dịch được một phần
  }
  function tr(s, depth = 0, name = false) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = norm(m[2]);
    if (!core) return s;
    let r = full(core, depth) ?? full(core, depth, true);
    if (r === null) {
      r = core;
      if (name) r = plain(r);
      else if (VI.test(r) && r.length > 12) for (const [vi, en] of phrases) if (r.includes(vi)) r = r.split(vi).join(en);
    }
    return m[1] + r + m[3];
  }
  const cache = new Map();
  const missing = new Set();                 // chữ còn tiếng Việt sau khi dịch (để kiểm tra lúc phát triển)
  function t(s) {
    if (lang !== 'en' || s == null) return s;
    s = String(s);
    let r = cache.get(s);
    if (r === undefined) {
      r = format(tr(s));
      if (VI.test(r)) missing.add(norm(s));
      if (cache.size > 5000) cache.clear();
      cache.set(s, r);
    }
    return r;
  }

  // ---------------------------------------------------------------- dịch trang, nhớ chữ gốc để đổi lại được
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'label'];
  const texts = new WeakMap(), attrs = new WeakMap();
  const skip = (el) => !el || el.closest?.('script, style, [data-no-i18n]');
  function doText(n) {
    const rec = texts.get(n);
    const src = rec && n.data === rec.out ? rec.src : n.data;
    if (!/\S/.test(src)) return;
    if (!rec && lang === 'vi') return;
    if (skip(n.parentElement)) return;
    const out = t(src);
    texts.set(n, { src, out });
    if (n.data !== out) n.data = out;
  }
  function doAttrs(el) {
    let rec = attrs.get(el);
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || (a === 'label' && el.tagName !== 'OPTGROUP')) continue;
      if (!rec && lang === 'vi') return;
      if (!rec) { rec = {}; attrs.set(el, rec); }
      const src = rec[a] && v === rec[a].out ? rec[a].src : v, out = skip(el) ? src : t(src);
      rec[a] = { src, out };
      if (v !== out) el.setAttribute(a, out);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? doText(n) : doAttrs(n);
  }
  new MutationObserver((list) => {
    if (lang === 'vi') return;
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') doText(m.target);
      else doAttrs(m.target);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });

  // ---------------------------------------------------------------- chữ vẽ trong canvas (biển hiệu, khung nhận diện, phiếu in)
  const C2 = window.CanvasRenderingContext2D?.prototype;
  const room = (g, x) => {                    // bề ngang còn lại quanh x: câu tiếng Anh dài hơn thì được bóp vừa khung, không bị cắt
    const W = g.canvas.width, k = g.getTransform(), at = k.a * x + k.e, pad = W * 0.02;
    const w = g.textAlign === 'center' ? 2 * Math.min(at, W - at) : g.textAlign === 'right' || g.textAlign === 'end' ? at : W - at;
    return k.b || k.c || w <= pad * 2 ? 1e5 : (w - pad * (g.textAlign === 'center' ? 2 : 1)) / Math.abs(k.a);
  };
  if (C2) for (const f of ['fillText', 'strokeText', 'measureText']) {
    const raw = C2[f];
    C2[f] = function (s, ...a) {
      if (lang !== 'en') return raw.call(this, s, ...a);
      const en = t(String(s));
      if (f !== 'measureText' && a.length === 2 && en !== String(s)) a.push(room(this, a[0]));
      return raw.call(this, en, ...a);
    };
  }

  // ---------------------------------------------------------------- đổi ngôn ngữ
  const remember = () => {                    // cookie: để server xuất file CSV đúng ngôn ngữ
    document.documentElement.lang = lang;
    document.cookie = `peace_lang=${lang}; path=/; max-age=31536000; samesite=lax`;
  };
  function paint() {
    document.querySelectorAll('img[data-src-en]').forEach((i) => { i.dataset.srcVi ??= i.getAttribute('src'); i.src = lang === 'en' ? i.dataset.srcEn : i.dataset.srcVi; });   // ảnh có chữ
    document.querySelectorAll('[data-lang-pick] button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  }
  function set(next, save = true) {
    next = next === 'en' ? 'en' : 'vi';
    if (next === lang) return;
    lang = next;
    if (save) try { localStorage.setItem(KEY, lang); } catch (_) { /* bỏ qua */ }
    remember();
    cache.clear();
    walk(document);
    paint();
    window.dispatchEvent(new CustomEvent('peace:lang', { detail: lang }));
  }
  window.addEventListener('storage', (e) => { if (e.key === KEY) set(e.newValue, false); });   // trang khác, màn hình ATM trong cảnh 3D

  // ô chuyển ngôn ngữ: <span data-lang-pick></span> đặt ở góc trên của trang
  const css = document.createElement('style');
  css.textContent = `[data-lang-pick]{display:inline-flex;flex:none;border:1.5px solid #15803d;border-radius:99px;overflow:hidden;background:#fff}
[data-lang-pick] button{min-width:40px;min-height:34px;padding:0 9px;border:0;margin:0;background:none;color:#14532d;font:700 14px/1 "Be Vietnam Pro",sans-serif;cursor:pointer}
[data-lang-pick] button[aria-pressed=true]{background:#15803d;color:#fff}
[data-lang-pick] button:focus-visible{outline:3px solid #86efac;outline-offset:-3px}`;
  document.head.appendChild(css);
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-lang-pick]').forEach((el) => {
      el.setAttribute('role', 'group');
      el.setAttribute('data-no-i18n', '');
      el.setAttribute('aria-label', 'Ngôn ngữ / Language');
      el.innerHTML = '<button type="button" data-lang="vi" lang="vi" title="Tiếng Việt">VI</button><button type="button" data-lang="en" lang="en" title="English">EN</button>';
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (b) { e.stopPropagation(); set(b.dataset.lang); } });
    });
    paint();
  });
  remember();
  if (lang === 'en') walk(document);        // phần đã có trước khi file này chạy (tiêu đề trang)
  window.PEACE_I18N = { t, set, missing, get lang() { return lang; } };
})();
