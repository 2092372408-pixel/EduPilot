// Read only the text needed for the lesson on this device. No markup or external
// relationships from the source document are passed to the page.
const MiB = 1024 * 1024;
const encoder = new TextEncoder();
const fail = (message, lessonHint) => { throw Object.assign(new Error(message), { lessonHint }); };
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');

async function pdfPages(data) {
  const pdf = await import('./lesson-vendor/pdf.js');
  pdf.GlobalWorkerOptions.workerSrc = new URL('./lesson-vendor/pdf.worker.js', import.meta.url).href;
  const task = pdf.getDocument({ data, isEvalSupported: false, useWasm: false, useSystemFonts: true, disableFontFace: true,
    useWorkerFetch: false, isImageDecoderSupported: false, maxImageSize: 0 });
  try {
    const doc = await task.promise;
    if (doc.numPages > 400) fail('PDF 最多 400 页，请分册导入。', 'Split PDFs longer than 400 pages before importing.');
    const pages = [];
    let length = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items.map(x => (x.str || '') + (x.hasEOL ? '\n' : ' ')).join('').trim();
      page.cleanup();
      if ((length += text.length) > 2 * MiB) fail('提取的正文过长，请拆分文件。');
      if (text) pages.push({ source: document.documentElement.lang === 'en' ? 'Page ' + i : '第 ' + i + ' 页', text });
    }
    return pages;
  } finally { await task.destroy(); }
}

async function officePages(data, slides) {
  const { Unzip, UnzipInflate } = await import('./lesson-vendor/fflate.js');
  const entries = new Map();
  let size = 0, count = 0;
  const zip = new Unzip(entry => {
    if (++count > 4000) fail('压缩包内文件过多。');
    if (slides ? !/^ppt\/slides\/slide[1-9]\d{0,3}\.xml$/.test(entry.name) : entry.name !== 'word/document.xml') return;
    if (entries.size >= 400 || entry.originalSize > 8 * MiB) fail('文档过大，请拆分后导入。');
    const decoder = new TextDecoder();
    let xml = '';
    entry.ondata = (error, chunk, final) => {
      if (error) throw error;
      if ((size += chunk.length) > 8 * MiB) fail('文档展开后过大，请拆分后导入。');
      xml += decoder.decode(chunk, { stream: !final });
      if (final) entries.set(entry.name, xml);
    };
    entry.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < data.length; i += 8192) zip.push(data.subarray(i, i + 8192), i + 8192 >= data.length);
  return [...entries.keys()].sort((a,b) => a.localeCompare(b, 'en', { numeric: true })).map((name, i) => {
    const xml = entries.get(name);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) fail('不支持带外部声明的文档。');
    const tree = new DOMParser().parseFromString(xml, 'application/xml');
    if (tree.querySelector('parsererror')) fail('文档格式不完整。');
    const lines = [];
    let characters = 0;
    for (const p of tree.getElementsByTagNameNS('*', 'p')) {
      const value = Array.from(p.getElementsByTagNameNS('*','t'), t => t.textContent).join('').trim();
      const style = p.getElementsByTagNameNS('*','pStyle')[0]?.getAttribute('w:val') || '';
      if ((characters += value.length) > 2 * MiB || lines.length > 60000) fail('提取的正文过长，请拆分文件。');
      if (value) lines.push((/^(Heading|标题)[1-4]/i.test(style) ? '# ' : '') + value);
    }
    return { source: slides ? (document.documentElement.lang === 'en' ? 'Slide ' : '幻灯片 ') + (i + 1) : '', text: lines.filter(Boolean).join('\n') };
  });
}

function splitLessons(pages, filename, remaining) {
  const lessons = [];
  for (const page of pages) {
    const source = [filename, page.source].filter(Boolean).join(' · ');
    let title = '', parts = [], length = 0;
    const flush = () => {
      const text = parts.join('\n').trim();
      if (text && lessons.length >= remaining) fail('超过 400 节，请拆成多门课。', 'Split the material into courses of up to 400 sections.');
      if (text) lessons.push({ title: (title || parts[0].split(/[。！？.!?]/u)[0] || filename).slice(0, 70), source, text });
      parts = []; length = 0;
    };
    for (const match of page.text.matchAll(/[^\r\n]+/g)) {
      const line = match[0].trim();
      if (!line) continue;
      if (/^(?:#{1,5}\s+|第[一二三四五六七八九十百\d]+[章节讲单元]|Chapter\s+\d+)/i.test(line) && line.length < 110) {
        flush();
        title = line.replace(/^#+\s*/, '');
        continue;
      }
      for (let pos = 0; pos < line.length; pos += 1800) {
        const part = line.slice(pos, pos + 1800);
        if (length && length + part.length > 2200) { flush(); title = ''; }
        parts.push(part); length += part.length + 1;
      }
    }
    flush();
  }
  return lessons;
}

export async function prepare(files, uid, report) {
  if (!files.length || files.length > 8 || files.reduce((s,f) => s + f.size,0) > 20 * MiB) fail('一次最多 8 个文件，合计不超过 20 MiB。', 'Select up to 8 files totaling 20 MiB or less.');
  const lessons = [], hashes = [];
  let total = 0;
  for (const file of files) {
    if (!file.size || file.size > 10 * MiB) fail('请选择非空文件，单个文件不超过 10 MiB。', 'Select a nonempty file up to 10 MiB.');
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['txt','md','markdown','json','docx','pptx','pdf'].includes(ext)) fail('请使用 PDF、Word、PPT、Markdown、TXT 或 JSON。', 'Choose PDF, DOCX, PPTX, Markdown, TXT or JSON.');
    report((document.documentElement.lang === 'en' ? 'Reading on this device · ' : '本机解析中 · ') + (hashes.length + 1) + ' / ' + files.length);
    const data = new Uint8Array(await file.arrayBuffer());
    hashes.push(hex(await crypto.subtle.digest('SHA-256', data)));
    let pages;
    if (ext === 'pdf') pages = await pdfPages(data);
    else if (ext === 'docx' || ext === 'pptx') pages = await officePages(data, ext === 'pptx');
    else {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
      if (text.includes('\0')) fail('请使用 UTF-8 纯文本。');
      if (ext === 'json') JSON.parse(text);
      pages = [{ text }];
    }
    if ((total += pages.reduce((n,p) => n + encoder.encode(p.text).length, 0)) > 2 * MiB) fail('每门课的提取正文最多 2 MiB，请分批建课。', 'Split the material into courses of up to 2 MiB of extracted text.');
    const group = splitLessons(pages, file.name.slice(0, 110), 400 - lessons.length);
    if (!group.length) fail('未提取到可学的文字。扫描件请先做文字识别，再导入。', 'No text found. Run OCR on scanned files before importing.');
    lessons.push(...group);
  }
  // No names or raw file hashes are used as server-side progress identifiers.
  const id = hex(await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(['lesson-v1',uid,...hashes]))));
  return { id, lessons, title: files[0].name.replace(/\.[^.]+$/, '').slice(0, 70), created: Date.now() };
}
