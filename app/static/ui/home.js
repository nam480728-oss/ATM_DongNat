// Trang chủ: ô tính tiền theo số chai, lon (giá lấy từ cài đặt, server ghi vào data-price).
const form = document.getElementById('calc'), sum = document.getElementById('sum');
const inputs = [...form.querySelectorAll('input')];
const count = (i) => Number(i.value) || 0;
const show = () => { sum.textContent = `${inputs.reduce((s, i) => s + count(i) * i.dataset.price, 0).toLocaleString('vi-VN')}đ`; };

form.addEventListener('submit', (e) => e.preventDefault());
form.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); show(); });
form.addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (!b) return;
  const i = b.parentElement.querySelector('input');
  i.value = Math.min(999, Math.max(0, count(i) + Number(b.dataset.step)));
  show();
});
show();          // trình duyệt có thể giữ lại số đã gõ khi tải lại trang
