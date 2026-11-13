import {
  BOOK_ORDER, bookShortLabel, chapterTitle, primaryBookId,
} from '../data/curriculum.js';
import { coverOf } from '../data/covers.js';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

/** 按「册 → 章 → 模型」把模型分组，章节按章号升序 */
export function groupByBookAndChapter(models, bookId) {
  const chapters = new Map();
  for (const model of models) {
    const ref = model.curriculumRefs.find((item) => item.bookId === bookId) ?? model.curriculumRefs[0];
    if (!ref) continue;
    if (!chapters.has(ref.chapter)) chapters.set(ref.chapter, []);
    chapters.get(ref.chapter).push(model);
  }
  return [...chapters.entries()].sort((a, b) => a[0] - b[0]);
}

function itemHtml(model, { activeId }) {
  const active = model.id === activeId;
  const hasCharts = (model.charts ?? []).length > 0;
  return `
    <button class="model-item ${active ? 'active' : ''}" data-model-id="${escapeHtml(model.id)}" aria-current="${active ? 'page' : 'false'}">
      <span class="model-item-dot" aria-hidden="true"></span>
      <span class="model-item-name">${escapeHtml(model.name)}</span>
      ${hasCharts ? '<span class="model-item-chart" title="含实时曲线" aria-hidden="true">∿</span>' : ''}
    </button>`;
}

/**
 * 渲染「册 → 章 → 模型」目录树。沙盒侧栏与首页模型库共用同一套结构，
 * 差别只在 openBooks 传 null 时全部展开且不可折叠。
 *
 * @param {object[]} models 已过滤好的模型定义
 * @param {object} options
 * @param {string|null} options.activeId 当前打开模型
 * @param {Set<string>|null} options.openBooks 展开的册；传 null 表示全部展开且不可折叠
 */
export function renderCatalogTree(models, { activeId = null, openBooks = null } = {}) {
  const locked = openBooks === null;
  const openSet = locked ? new Set(BOOK_ORDER) : openBooks;

  const html = BOOK_ORDER.map((bookId) => {
    const items = models.filter((model) => primaryBookId(model) === bookId);
    if (!items.length) return '';
    const open = openSet.has(bookId);

    const chapterHtml = groupByBookAndChapter(items, bookId).map(([chapter, group]) => `
      <div class="chapter-block">
        <div class="chapter-title">第 ${chapter} 章 ${escapeHtml(chapterTitle(bookId, chapter))}</div>
        ${group.map((model) => itemHtml(model, { activeId })).join('')}
      </div>`).join('');

    return `
      <div class="book-group ${open ? 'is-open' : ''}" data-book="${bookId}">
        <button class="book-head" data-book-toggle="${bookId}" aria-expanded="${open}" ${locked ? 'disabled' : ''}>
          <span class="book-thumb">
            <img src="${coverOf(bookId)}" alt="" loading="lazy" decoding="async" aria-hidden="true" />
          </span>
          <span class="book-name">${escapeHtml(bookShortLabel(bookId))}</span>
          <span class="book-count">${items.length}</span>
          <span class="chevron" aria-hidden="true"></span>
        </button>
        <div class="book-body"><div class="book-body-inner">${chapterHtml}</div></div>
      </div>`;
  }).join('');

  return html || '<p class="catalog-empty">没有找到相关模型</p>';
}
