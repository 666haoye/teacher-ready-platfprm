/**
 * 教材封面图。
 *
 * 图片由 `npm run covers`（scripts/extract-covers.mjs）用 pdf.js 把
 * `教材资料/` 下六册 PDF 的第 1 页渲染而来，产物在 `public/covers/<bookId>.jpg`
 * （595×842，单张约 40–80 kB）。只有更换教材 PDF 时才需要重跑，产物已入库。
 *
 * 这里集中登记路径，首页教材卡、教材详情页 hero、沙盒侧栏三处共用，
 * 新增一册只需在此加一行。
 */
const COVERS = {
  'compulsory-1': '/covers/compulsory-1.jpg',
  'compulsory-2': '/covers/compulsory-2.jpg',
  'compulsory-3': '/covers/compulsory-3.jpg',
  'selective-1': '/covers/selective-1.jpg',
  'selective-2': '/covers/selective-2.jpg',
  'selective-3': '/covers/selective-3.jpg',
};

/** 该册封面的 URL；未登记时返回 null，调用方自行降级为文字徽标 */
export function coverOf(bookId) {
  return COVERS[bookId] ?? null;
}

export { COVERS };
