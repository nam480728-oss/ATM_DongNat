// Chọn khu đang mở (window.AREA_SLUG do server ghi vào trang) và bố cục khung phố của khu đó.
// Mỗi khu là một module trong city/areas/: bố cục gần trạm (L), cảnh xa (build), mặt đất, va chạm, bản đồ nhỏ, ban đêm.
//
// Hệ tọa độ "phố" chung mọi khu: trạm giữa ở gốc, 3 trạm thẳng hàng theo trục x, mặt trước trạm quay về +z
// (phía đường / quảng trường / cửa hàng), -z là sau lưng trạm (biển, sông, tượng, núi, cầu).
import myKhe from './areas/myKhe.js';
import cauRong from './areas/cauRong.js';
import linhUng from './areas/linhUng.js';
import nguHanhSon from './areas/nguHanhSon.js';
import cauVang from './areas/cauVang.js';

const AREAS = { 'my-khe': myKhe, 'cau-rong': cauRong, 'linh-ung': linhUng, 'ngu-hanh-son': nguHanhSon, 'cau-vang': cauVang };

export const AREA = AREAS[window.AREA_SLUG] || myKhe;
/** Bố cục gần trạm của khu đang mở (m) */
export const L = AREA.L;

/** Mặc định cho các phần khu không tự khai báo */
export const DEFAULT_VIEW = { fog: [35, 150], fogColor: 0xdbeaf5, far: 240, clampX: 70, clampZ: [-26, 24] };
export const VIEW = { ...DEFAULT_VIEW, ...(AREA.view || {}) };
