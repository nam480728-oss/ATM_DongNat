// Đăng nhập, đăng ký, quên mật khẩu.
import { $, $$, api, onSubmit, otpForm } from './lib.js';

const root = $('.auth');
const done = () => { location.href = root.dataset.next; };

function go(view) {
  $$('[data-view]', root).forEach((s) => { s.hidden = s.dataset.view !== view; });
  if (view !== 'otp') $(`[data-view=${view}] input`).focus();
}
$$('[data-go]', root).forEach((b) => b.addEventListener('click', () => {
  // mang số điện thoại đã gõ sang màn hình kế tiếp
  const phone = $('input[name=phone]', b.closest('section'))?.value;
  const next = $(`[data-view=${b.dataset.go}] input[name=phone]`);
  if (phone && next && !next.value) next.value = phone;
  go(b.dataset.go);
}));

onSubmit($('#f-login'), async (d) => { await api('/api/auth/login', d); done(); });

for (const kind of ['signup', 'reset']) {
  onSubmit($(`#f-${kind}`), async (d) => {
    if (d.password !== d.password2) throw new Error('Hai lần nhập mật khẩu chưa giống nhau');
    const send = () => api(`/api/auth/${kind}/send`, d);
    const { phone } = await send();
    go('otp');
    otpForm($('#otp'), {
      phone, demo: root.dataset.demo, button: kind === 'signup' ? 'Tạo tài khoản' : 'Đổi mật khẩu',
      verify: async (code) => { await api(`/api/auth/${kind}`, { ...d, code }); done(); },
      resend: send, back: () => go(kind),
    });
  });
}
