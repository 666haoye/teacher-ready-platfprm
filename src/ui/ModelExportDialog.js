// 模型库批量导出离线 HTML 弹窗组件
// - 支持按「全部 / 教材实验 / 贵州特色」、人教版 6 册教材与关键词筛选勾选
// - 单选 1 个模型：直接走「另存为单个 HTML」（showSaveFilePicker，100% 支持桌面/D盘/U盘，受阻自动降级浏览器下载）
// - 多选 ≥ 2 个模型：推荐「打包导出 ZIP（含离线模型目录.html）」，或「批量写入新建子文件夹（带权限核验与落盘字节校验）」

import { BOOK_ORDER, bookLabel, bookShortLabel, chapterTitle, primaryBookId } from '../data/curriculum.js';
import { isGuizhouModel, regionMeta, regionOf } from '../data/domains.js';
import { downloadBlob } from '../utils/capture.js';
import {
  describeFsError,
  ensureDirReadWritePermission,
  formatByteSize,
  isValidHtmlBytes,
  writeAndVerifyHandle,
} from '../utils/exportFs.js';
import { buildZipBlob } from '../utils/zip.js';

const CONCURRENCY = 4;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

export function safeFileName(name) {
  return String(name ?? '模型').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/\s+/g, ' ').trim();
}

export function modelExportFilename(model) {
  const book = bookShortLabel(primaryBookId(model));
  const title = safeFileName(model.name || model.id);
  return `${book}-${title}.html`;
}

function buildOfflineCatalogHtml(items) {
  const cards = items.map(({ model, filename }) => {
    const ref = model.curriculumRefs?.[0];
    const chap = ref ? `${bookLabel(ref.bookId)} · 第 ${ref.chapter} 章 ${chapterTitle(ref.bookId, ref.chapter)}` : '';
    const badge = isGuizhouModel(model) ? `山隅通象 · ${regionMeta(regionOf(model)).badge}` : '教材实验';
    return `
      <a class="card" href="./${encodeURIComponent(filename)}">
        <div class="card-top"><span class="badge">${escapeHtml(badge)}</span><span class="chap">${escapeHtml(chap)}</span></div>
        <h3>${escapeHtml(model.name)}</h3>
        <p>${escapeHtml(model.summary || '')}</p>
        <span class="go">离线打开演示 →</span>
      </a>`;
  }).join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>物理沙盒 · 离线模型库目录（共 ${items.length} 个）</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 28px clamp(16px, 4vw, 48px) 56px; background: #f3f7f7; color: #14252c; font-family: "PingFang SC","Microsoft YaHei",system-ui,sans-serif; }
    header { max-width: 1180px; margin: 0 auto 24px; padding-bottom: 16px; border-bottom: 1px solid #d7e4e2; }
    h1 { margin: 0 0 6px; font-size: 24px; color: #0f2428; }
    header p { margin: 0; font-size: 13.5px; color: #5b7175; }
    .grid { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
    .card { display: flex; flex-direction: column; gap: 8px; padding: 18px; background: #fff; border: 1px solid #dce8e6; border-radius: 14px; text-decoration: none; color: inherit; transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease; }
    .card:hover { transform: translateY(-2px); border-color: #0f766e; box-shadow: 0 10px 24px rgba(15,118,110,.12); }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; }
    .badge { padding: 2px 8px; border-radius: 99px; background: #e6f5f2; color: #0f6d65; font-weight: 600; flex: none; }
    .chap { color: #6a7f83; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .card h3 { margin: 2px 0 0; font-size: 15.5px; color: #0e1e26; }
    .card p { margin: 0; font-size: 12.5px; line-height: 1.6; color: #5c7075; flex: 1 1 auto; }
    .go { font-size: 12.5px; font-weight: 650; color: #0f766e; margin-top: 4px; }
  </style>
</head>
<body>
  <header>
    <h1>物理沙盒 · 离线模型库目录</h1>
    <p>共导出 ${items.length} 个离线单文件交互演示（无需联网，直接点击下方任意卡片即可打开上课演示）。</p>
  </header>
  <main class="grid">${cards}</main>
</body>
</html>`;
}

export class ModelExportDialog {
  constructor(models = []) {
    this.models = models.filter((m) => Boolean(m.htmlPath));
    this.selected = new Set();
    this.category = 'all'; // all | textbook | guizhou
    this.bookId = 'all';
    this.search = '';
    this.includeCatalog = true;
    this.busy = false;
    this.abortController = null;

    this.dialog = document.createElement('dialog');
    this.dialog.className = 'model-export-dialog';
    this.dialog.innerHTML = this.#template();
    document.body.append(this.dialog);
    this.q = (sel) => this.dialog.querySelector(sel);
    this.bind();
    this.renderList();
  }

  #template() {
    const bookOptions = [
      '<option value="all">全部教材（6 册）</option>',
      ...BOOK_ORDER.map((id) => `<option value="${escapeHtml(id)}">${escapeHtml(bookLabel(id))}</option>`),
    ].join('');

    return `
      <div class="med-shell">
        <header class="med-head">
          <div>
            <h2>导出模型库离线 HTML</h2>
            <p>单选 1 个可直接「另存为单个 HTML」（支持桌面 / U 盘）；多选可打包为离线 ZIP 或批量写入新建子文件夹。</p>
          </div>
          <button type="button" class="med-close" data-med-close aria-label="关闭">×</button>
        </header>

        <div class="med-toolbar">
          <div class="med-chips" role="group" aria-label="模型分类">
            <button type="button" class="med-chip is-active" data-med-cat="all">全部 (${this.models.length})</button>
            <button type="button" class="med-chip" data-med-cat="textbook">教材实验 (${this.models.filter((m) => !isGuizhouModel(m)).length})</button>
            <button type="button" class="med-chip" data-med-cat="guizhou">山隅通象 (${this.models.filter((m) => isGuizhouModel(m)).length})</button>
          </div>
          <div class="med-filters">
            <select class="med-select" id="med-book" aria-label="按教材筛选">${bookOptions}</select>
            <input class="med-search" id="med-search" type="search" placeholder="搜索模型名称、章节或关键词…" autocomplete="off" />
          </div>
          <div class="med-select-bar">
            <div class="med-select-actions">
              <button type="button" class="med-link-btn" data-med-select-all>全选当前列表</button>
              <button type="button" class="med-link-btn" data-med-clear>清空勾选</button>
            </div>
            <label class="med-catalog-opt" id="med-catalog-wrap">
              <input type="checkbox" id="med-include-catalog" checked />
              <span id="med-catalog-label">附带离线「模型目录.html」导航页</span>
            </label>
          </div>
        </div>

        <div class="med-list" id="med-list" role="region" aria-label="可导出模型列表"></div>

        <div class="med-progress-wrap" id="med-progress-wrap" hidden>
          <div class="med-progress-track"><div class="med-progress-bar" id="med-progress-bar"></div></div>
          <span class="med-progress-text" id="med-progress-text">准备中…</span>
        </div>

        <footer class="med-foot">
          <div class="med-status" id="med-status" role="status" aria-live="polite">已选 0 个模型</div>
          <div class="med-actions">
            <button type="button" class="med-btn-cancel" id="med-cancel" hidden>取消导出</button>
            <button type="button" class="med-btn-secondary" id="med-export-dir" disabled>📁 批量写入子文件夹</button>
            <button type="button" class="med-btn-primary" id="med-export-pack" disabled>⬇ 导出离线文件</button>
          </div>
        </footer>
      </div>`;
  }

  show() {
    if (!this.busy) {
      this.q('#med-progress-wrap').hidden = true;
      this.updateFooter();
    }
    this.dialog.showModal();
  }

  filteredModels() {
    const term = this.search.trim().toLocaleLowerCase();
    return this.models.filter((model) => {
      if (this.category === 'textbook' && isGuizhouModel(model)) return false;
      if (this.category === 'guizhou' && !isGuizhouModel(model)) return false;
      if (this.bookId !== 'all' && primaryBookId(model) !== this.bookId) return false;
      if (!term) return true;
      const ref = model.curriculumRefs?.[0];
      const text = [
        model.name,
        model.summary,
        ...(model.tags ?? []),
        ref ? bookLabel(ref.bookId) : '',
        ref ? bookShortLabel(ref.bookId) : '',
        ref ? chapterTitle(ref.bookId, ref.chapter) : '',
      ].join(' ').toLocaleLowerCase();
      return text.includes(term);
    });
  }

  renderList() {
    const list = this.filteredModels();
    const host = this.q('#med-list');
    if (list.length === 0) {
      host.innerHTML = '<div class="med-empty">没有符合筛选条件的模型。</div>';
      this.updateFooter();
      return;
    }

    host.innerHTML = list.map((model) => {
      const checked = this.selected.has(model.id);
      const ref = model.curriculumRefs?.[0];
      const meta = ref ? `${bookShortLabel(ref.bookId)} · 第 ${ref.chapter} 章` : '';
      const tag = isGuizhouModel(model) ? `山隅通象 · ${regionMeta(regionOf(model)).badge}` : '教材实验';
      return `
        <label class="med-item${checked ? ' is-checked' : ''}">
          <input type="checkbox" data-med-id="${escapeHtml(model.id)}" ${checked ? 'checked' : ''} />
          <span class="med-item-body">
            <strong>${escapeHtml(model.name)}</strong>
            <small><i class="med-tag">${tag}</i> ${escapeHtml(meta)}</small>
          </span>
        </label>`;
    }).join('');
    this.updateFooter();
  }

  updateFooter(customStatus = null, isError = false) {
    const count = this.selected.size;
    const isSingle = count === 1;
    const statusEl = this.q('#med-status');
    statusEl.classList.toggle('is-error', isError);
    statusEl.textContent = customStatus ?? (
      count === 0
        ? '请勾选要导出的模型'
        : isSingle
          ? '已选 1 个模型：点右侧「另存为单个 HTML」可直接存到桌面或 U 盘'
          : `已选 ${count} / ${this.models.length} 个模型`
    );

    const catInput = this.q('#med-include-catalog');
    const catWrap = this.q('#med-catalog-wrap');
    const catLabel = this.q('#med-catalog-label');
    catInput.disabled = this.busy || isSingle;
    catWrap.classList.toggle('is-disabled', isSingle);
    catLabel.textContent = isSingle
      ? '附带离线「模型目录.html」（多选 ≥ 2 个时启用）'
      : '附带离线「模型目录.html」导航页';

    const dirBtn = this.q('#med-export-dir');
    const packBtn = this.q('#med-export-pack');
    const cancelBtn = this.q('#med-cancel');
    const supportsDir = typeof window.showDirectoryPicker === 'function';

    cancelBtn.hidden = !this.busy;
    dirBtn.disabled = this.busy || count < 2 || !supportsDir;
    dirBtn.title = !supportsDir
      ? '当前浏览器不支持选择文件夹，请使用右侧打包导出 ZIP'
      : isSingle
        ? '单个模型请直接点击右侧「另存为单个 HTML」，支持直接保存到桌面或 U 盘'
        : '将所选 HTML 逐个写入新建子文件夹（浏览器安全限制：请先在桌面新建空文件夹再选，不可直接选桌面本身）';

    packBtn.disabled = this.busy || count === 0;
    packBtn.textContent = count === 0
      ? '⬇ 导出离线文件'
      : isSingle
        ? '⬇ 另存为单个 HTML'
        : `⬇ 打包导出 ZIP（${count}）`;
  }

  bind() {
    this.q('[data-med-close]').addEventListener('click', () => {
      if (this.busy) this.abortController?.abort();
      this.dialog.close();
    });

    this.dialog.addEventListener('click', (event) => {
      const catBtn = event.target.closest('[data-med-cat]');
      if (catBtn && !this.busy) {
        this.category = catBtn.dataset.medCat;
        this.dialog.querySelectorAll('[data-med-cat]').forEach((b) => b.classList.toggle('is-active', b === catBtn));
        this.renderList();
        return;
      }
      if (event.target.closest('[data-med-select-all]') && !this.busy) {
        this.filteredModels().forEach((m) => this.selected.add(m.id));
        this.renderList();
        return;
      }
      if (event.target.closest('[data-med-clear]') && !this.busy) {
        this.selected.clear();
        this.renderList();
      }
    });

    this.q('#med-book').addEventListener('change', (e) => {
      this.bookId = e.target.value;
      this.renderList();
    });

    this.q('#med-search').addEventListener('input', (e) => {
      this.search = e.target.value;
      this.renderList();
    });

    this.q('#med-include-catalog').addEventListener('change', (e) => {
      this.includeCatalog = e.target.checked;
      this.updateFooter();
    });

    this.q('#med-list').addEventListener('change', (e) => {
      const id = e.target?.dataset?.medId;
      if (!id) return;
      if (e.target.checked) this.selected.add(id);
      else this.selected.delete(id);
      e.target.closest('.med-item')?.classList.toggle('is-checked', e.target.checked);
      this.updateFooter();
    });

    this.q('#med-cancel').addEventListener('click', () => {
      this.abortController?.abort();
    });

    this.q('#med-export-dir').addEventListener('click', () => void this.exportToDirectory());
    this.q('#med-export-pack').addEventListener('click', () => void this.exportAsPackage());
  }

  selectedModels() {
    return this.models.filter((m) => this.selected.has(m.id));
  }

  setProgress(done, total, label) {
    const wrap = this.q('#med-progress-wrap');
    const bar = this.q('#med-progress-bar');
    const text = this.q('#med-progress-text');
    wrap.hidden = false;
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    bar.style.width = `${pct}%`;
    text.textContent = label || `已完成 ${done} / ${total}`;
  }

  async fetchSelectedFiles(models, signal, onProgress) {
    const usedNames = new Set();
    const items = models.map((model) => {
      let filename = modelExportFilename(model);
      if (usedNames.has(filename)) filename = `${model.id}.html`;
      usedNames.add(filename);
      return { model, filename };
    });

    const results = new Array(items.length);
    const failed = [];
    let completed = 0;
    let cursor = 0;

    const worker = async () => {
      while (cursor < items.length) {
        if (signal.aborted) return;
        const idx = cursor++;
        const item = items[idx];
        try {
          const resp = await fetch(item.model.htmlPath, { signal, cache: 'no-store' });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const bytes = new Uint8Array(await resp.arrayBuffer());
          if (!isValidHtmlBytes(bytes)) {
            throw new Error(`返回内容不是有效 HTML（${bytes.byteLength} B）`);
          }
          results[idx] = { ...item, bytes };
        } catch (error) {
          if (error?.name === 'AbortError') return;
          failed.push({ name: item.model.name, reason: error?.message || '读取失败' });
        } finally {
          completed += 1;
          onProgress(completed, items.length, item.model.name);
        }
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, items.length) }, () => worker());
    await Promise.all(workers);
    return { entries: results.filter(Boolean), failed };
  }

  async exportToDirectory() {
    const list = this.selectedModels();
    if (!list.length || this.busy) return;
    if (list.length === 1) {
      await this.exportAsPackage();
      return;
    }
    if (typeof window.showDirectoryPicker !== 'function') {
      this.updateFooter('当前浏览器不支持文件夹写入，请使用右侧「打包导出 ZIP」。', true);
      return;
    }

    let dirHandle;
    try {
      dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      await ensureDirReadWritePermission(dirHandle);
    } catch (error) {
      const info = describeFsError(error, 'dir');
      this.updateFooter(info.text, !info.aborted);
      return;
    }

    this.busy = true;
    this.abortController = new AbortController();
    this.updateFooter(`正在导出 ${list.length} 个模型到文件夹「${dirHandle.name}」…`);
    this.setProgress(0, list.length, `准备导出 0 / ${list.length}`);

    try {
      const { entries, failed } = await this.fetchSelectedFiles(
        list,
        this.abortController.signal,
        (done, total, name) => this.setProgress(done, total, `正在读取 (${done}/${total})：${name}`),
      );
      if (this.abortController.signal.aborted) {
        this.updateFooter('已取消导出。');
        return;
      }

      let written = 0;
      let totalBytes = 0;
      const writeFailed = [...failed];
      for (const item of entries) {
        if (this.abortController.signal.aborted) break;
        try {
          const fh = await dirHandle.getFileHandle(item.filename, { create: true });
          const blob = new Blob([item.bytes], { type: 'text/html;charset=utf-8' });
          totalBytes += await writeAndVerifyHandle(fh, blob);
          written += 1;
          this.setProgress(written, entries.length, `已写入并校验 (${written}/${entries.length})：${item.filename}`);
        } catch (error) {
          const info = describeFsError(error, 'dir');
          writeFailed.push({ name: item.model.name, reason: info.text });
        }
      }

      let catalogNote = '';
      if (this.includeCatalog && written > 0 && !this.abortController.signal.aborted) {
        try {
          const catHandle = await dirHandle.getFileHandle('模型目录.html', { create: true });
          const catBlob = new Blob([buildOfflineCatalogHtml(entries)], { type: 'text/html;charset=utf-8' });
          await writeAndVerifyHandle(catHandle, catBlob);
          catalogNote = '及「模型目录.html」';
        } catch (error) {
          const info = describeFsError(error, 'dir');
          writeFailed.push({ name: '模型目录.html', reason: info.text });
        }
      }

      if (writeFailed.length > 0) {
        const firstReason = writeFailed[0]?.reason ? `；原因：${writeFailed[0].reason}` : '';
        this.updateFooter(
          `成功写入 ${written} 个，${writeFailed.length} 个失败（${writeFailed.slice(0, 2).map((f) => f.name).join('、')}）${firstReason}`,
          true,
        );
      } else {
        this.updateFooter(
          `导出成功！已将 ${written} 个模型${catalogNote}（共 ${formatByteSize(totalBytes)}）写入并校验到文件夹「${dirHandle.name}」。`,
        );
      }
    } catch (error) {
      const info = describeFsError(error, 'dir');
      this.updateFooter(`导出失败：${info.text}`, true);
    } finally {
      this.busy = false;
      this.abortController = null;
      this.updateFooter(this.q('#med-status').textContent, this.q('#med-status').classList.contains('is-error'));
    }
  }

  async exportAsPackage() {
    const list = this.selectedModels();
    if (!list.length || this.busy) return;

    const singleDirectHtml = list.length === 1;
    const suggestedName = singleDirectHtml
      ? modelExportFilename(list[0])
      : `物理沙盒离线模型库-${list.length}个模型.zip`;

    // 趁用户点击手势有效，优先拉起系统「另存为」（单文件/ZIP 均 100% 支持直接存到桌面或 U 盘）
    let fileHandle = null;
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        fileHandle = await window.showSaveFilePicker({
          suggestedName,
          types: singleDirectHtml
            ? [{ description: 'HTML 离线演示', accept: { 'text/html': ['.html'] } }]
            : [{ description: 'ZIP 离线模型库压缩包', accept: { 'application/zip': ['.zip'] } }],
        });
      } catch (error) {
        if (error?.name === 'AbortError') {
          this.updateFooter('已取消保存。');
          return;
        }
        // 非用户取消（如环境拦截）不阻塞，继续自动降级为浏览器下载
        fileHandle = null;
      }
    }

    this.busy = true;
    this.abortController = new AbortController();
    this.updateFooter(singleDirectHtml ? `正在读取「${list[0].name}」…` : `正在打包 ${list.length} 个模型…`);
    this.setProgress(0, list.length, `准备读取 0 / ${list.length}`);

    try {
      const { entries, failed } = await this.fetchSelectedFiles(
        list,
        this.abortController.signal,
        (done, total, name) => this.setProgress(done, total, `正在读取 (${done}/${total})：${name}`),
      );
      if (this.abortController.signal.aborted) {
        this.updateFooter('已取消导出。');
        return;
      }
      if (entries.length === 0) {
        const reason = failed[0]?.reason ? `（${failed[0].reason}）` : '';
        this.updateFooter(`所选模型读取失败${reason}，请检查本地服务是否正常。`, true);
        return;
      }

      let outBlob;
      if (singleDirectHtml) {
        outBlob = new Blob([entries[0].bytes], { type: 'text/html;charset=utf-8' });
      } else {
        this.setProgress(entries.length, entries.length, '正在生成 ZIP 离线压缩包…');
        const zipEntries = entries.map((item) => ({ name: item.filename, data: item.bytes }));
        if (this.includeCatalog) {
          zipEntries.unshift({ name: '模型目录.html', data: buildOfflineCatalogHtml(entries) });
        }
        outBlob = buildZipBlob(zipEntries);
      }

      const sizeText = formatByteSize(outBlob.size);
      let savedVia = '';
      if (fileHandle) {
        try {
          await writeAndVerifyHandle(fileHandle, outBlob);
          savedVia = `已保存并校验为「${fileHandle.name || suggestedName}」（${sizeText}）`;
        } catch (writeErr) {
          // 写入所选路径受阻时自动降级为浏览器下载，确保用户一定能拿到文件
          downloadBlob(outBlob, suggestedName);
          const info = describeFsError(writeErr, 'save');
          savedVia = `直接写入受阻（${info.text}），已自动改为浏览器下载「${suggestedName}」（${sizeText}）`;
        }
      } else {
        downloadBlob(outBlob, suggestedName);
        savedVia = `已交由浏览器下载「${suggestedName}」（${sizeText}）`;
      }

      const failSuffix = failed.length > 0 ? `；另有 ${failed.length} 个读取失败` : '';
      this.updateFooter(`导出完成！${savedVia}${failSuffix}。`, failed.length > 0);
    } catch (error) {
      const info = describeFsError(error, 'save');
      this.updateFooter(`导出失败：${info.text}`, true);
    } finally {
      this.busy = false;
      this.abortController = null;
      this.updateFooter(this.q('#med-status').textContent, this.q('#med-status').classList.contains('is-error'));
    }
  }

  dispose() {
    this.abortController?.abort();
    this.dialog.remove();
  }
}
