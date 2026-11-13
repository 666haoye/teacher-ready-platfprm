import curriculum from './curriculum.json';

/** 教材册在界面上的短标签（侧栏折叠头、筛选 chip 用） */
const BOOK_SHORT = {
  'compulsory-1': '必修一',
  'compulsory-2': '必修二',
  'compulsory-3': '必修三',
  'selective-1': '选修一',
  'selective-2': '选修二',
  'selective-3': '选修三',
};

/** 展示顺序：遵循实际教学进度，而不是 JSON 里的书写顺序 */
export const BOOK_ORDER = [
  'compulsory-1', 'compulsory-2', 'compulsory-3',
  'selective-1', 'selective-2', 'selective-3',
];

const bookIndex = new Map(curriculum.books.map((book) => [book.id, book]));

export function bookLabel(bookId) {
  return bookIndex.get(bookId)?.label ?? bookId;
}

export function bookShortLabel(bookId) {
  return BOOK_SHORT[bookId] ?? bookLabel(bookId);
}

export function chapterTitle(bookId, chapter) {
  const book = bookIndex.get(bookId);
  return book?.chapters.find((item) => item.id === chapter)?.title ?? '';
}

/** 「必修第二册 · 第 5 章 抛体运动」 */
export function chapterLabel(ref) {
  if (!ref) return '';
  const title = chapterTitle(ref.bookId, ref.chapter);
  return `${bookLabel(ref.bookId)} · 第 ${ref.chapter} 章${title ? ` ${title}` : ''}`;
}

/** 「必修二 · 第 5 章」——卡片 chip 这类窄容器用 */
export function chapterShortLabel(ref) {
  if (!ref) return '';
  return `${bookShortLabel(ref.bookId)} · 第 ${ref.chapter} 章`;
}

/** 某册教材下所有出现过的章节（按章号排序），供侧栏分组使用 */
export function chaptersOf(models, bookId) {
  const chapters = new Map();
  for (const model of models) {
    const ref = model.curriculumRefs.find((item) => item.bookId === bookId) ?? model.curriculumRefs[0];
    if (!ref || ref.bookId !== bookId) continue;
    if (!chapters.has(ref.chapter)) chapters.set(ref.chapter, []);
    chapters.get(ref.chapter).push(model);
  }
  return [...chapters.entries()].sort((a, b) => a[0] - b[0]);
}

/** 模型属于哪一册（用于首页筛选与侧栏归属） */
export function primaryBookId(model) {
  return model.curriculumRefs[0]?.bookId ?? BOOK_ORDER[0];
}
