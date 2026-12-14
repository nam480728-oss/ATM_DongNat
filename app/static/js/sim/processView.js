// Dàn dựng góc nhìn khi máy làm việc (tắt được ở panel Dev):
//   quét khay -> nhìn vào khay (bật cắt vách); có rác lạ -> nhìn cửa đang bung hé;
//   quét xong, hợp lệ -> về màn hình ATM để thấy ngay số tiền. Máy phân loại tiếp ở bên trong:
//   bảng góc phải báo tiến độ, bấm "Xem bên trong" (inside) mới bay vào xem.
import { flyTo } from '../ui/viewButtons.js';

export const INTAKE_VIEW = { pos: [1.05, 1.85, 1.55], target: [0, 1.2, 0.35] };
export const SORTER_VIEW = { pos: [-1.3, 2.75, 2.75], target: [-0.1, 1.22, 0.3] };

export function setupProcessView(ctx, bridge) {
  let auto = true;
  let inside = false;
  const atScreen = () => !ctx.player || ctx.player.atStation;
  ctx.processView = {
    setAuto(v) { auto = v; }, get auto() { return auto; },
    get inside() { return inside; },
    /** Xem máy phân loại bên trong / về lại màn hình ATM */
    setInside(on) {
      inside = on;
      ctx.cutaway.set(on);
      flyTo(ctx.camera, ctx.controls, on ? SORTER_VIEW : atScreen() ? 'panel' : 'overview', 1.2);
    },
  };
  let prev = {};
  let slotCut = false;
  bridge.onState((s) => {
    const intake = s.processing;
    const sorting = !!s.sorter?.running;
    const wasIntake = prev.processing, wasSorting = !!prev.sorter?.running;
    const alarmNow = s.state === 'ALARM' && prev.state !== 'ALARM';
    prev = s;
    if (!sorting && wasSorting && inside) { setTimeout(() => { if (inside && !ctx.serverState?.processing) ctx.processView.setInside(false); }, 1200); return; }
    // điều khiển nhân vật đang đi lại (không đứng dùng trạm): không giật camera đi chỗ khác
    if (!auto || !atScreen()) return;
    if (intake && !wasIntake) {
      inside = false;
      ctx.cutaway.set(true);
      flyTo(ctx.camera, ctx.controls, INTAKE_VIEW, 1.1);
    } else if (alarmNow) {
      ctx.cutaway.set(false);
      flyTo(ctx.camera, ctx.controls, 'door', 1.0);
    } else if (!intake && wasIntake) {             // quét xong (hợp lệ / khay trống): số tiền hiện ngay trên màn hình
      ctx.cutaway.set(false);
      flyTo(ctx.camera, ctx.controls, 'panel', 0.9);
    }
    // Vật bỏ qua lỗ từ thiện: chỉ bật cắt vách để nhìn băng chuyền, không kéo camera đi
    const slot = !!s.sorter?.belt_busy;
    if (slot && !slotCut && !ctx.cutaway.on) { slotCut = true; ctx.cutaway.set(true); }
    if (slotCut && !slot) {
      slotCut = false;
      setTimeout(() => { if (!ctx.serverState?.sorter?.running && !ctx.serverState?.processing) ctx.cutaway.set(false); }, 1500);
    }
  });
}
