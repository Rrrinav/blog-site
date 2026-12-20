(() => {
  'use strict';

  const article = document.querySelector('.post') || document.getElementById('post-content');
  if (!article) return;

  // ---------------------------------------------------------------------------
  // Prose enhancements: alerts, responsive tables, and code cards.
  // ---------------------------------------------------------------------------

  const PROSE_LABELS = {
    bash: 'Bash', sh: 'Bash', shell: 'Bash', zsh: 'Bash',
    c: 'C', h: 'C', cpp: 'C++', 'c++': 'C++',
    text: 'Output', txt: 'Output', asm: 'Assembly', json: 'JSON',
    yaml: 'YAML', js: 'JavaScript', ts: 'TypeScript', html: 'HTML',
    css: 'CSS', md: 'Markdown', python: 'Python', py: 'Python',
  };
  const OUTPUT_LANGUAGES = new Set(['text', 'txt']);

  function proseLanguageLabel(language) {
    const key = String(language || '').trim().toLowerCase();
    return PROSE_LABELS[key] || (key ? key[0].toUpperCase() + key.slice(1) : 'Code');
  }

  function escapeHtml(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  const C_TYPES = new Set(['void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned', 'struct', 'union', 'enum', 'const', 'volatile', 'static', 'extern', 'inline', 'typeof', '__u8', '__u16', '__u32', '__u64', '__s8', '__s16', '__s32', '__s64', '__be16', '__be32', '__sum16', 'size_t', '_Bool', 'auto', 'register', 'restrict', 'bool', 'nullptr']);
  const C_KEYWORDS = new Set(['return', 'if', 'else', 'for', 'while', 'do', 'break', 'continue', 'switch', 'case', 'default', 'goto', 'sizeof', 'typedef', 'class', 'namespace', 'using', 'template', 'public', 'private']);
  const SHELL_KEYWORDS = new Set(['sudo', 'bpftool', 'clang', 'clang++', 'gcc', 'make', 'dd', 'rm', 'mv', 'cp', 'ls', 'cat', 'cd', 'mkdir', 'mount', 'umount', 'echo', 'export', 'source', 'ip', 'tc', 'perf', 'bpftrace', 'node', 'python3', 'curl', 'git', 'grep', 'awk', 'sed', 'sleep', 'if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'while', 'case', 'esac', 'function', 'local', 'return', 'watch', 'ping', 'nc', 'file', 'llvm-readelf', 'llvm-objdump', 'python3']);

  function highlightC(code) {
    let out = '';
    const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(^[ \t]*#[ \t]*[a-zA-Z]+)|(<[^>\n]+>)|(\b(?:0x[0-9a-fA-F]+|\d+)\b)|([A-Za-z_]\w*)/gm;
    let last = 0;
    for (const match of code.matchAll(re)) {
      out += escapeHtml(code.slice(last, match.index));
      const [text, comment, string, directive, header, number, ident] = match;
      if (comment) out += `<span class="comment">${escapeHtml(text)}</span>`;
      else if (string) out += `<span class="str">${escapeHtml(text)}</span>`;
      else if (directive) out += `<span class="kw">${escapeHtml(text)}</span>`;
      else if (header) out += `<span class="str">${escapeHtml(text)}</span>`;
      else if (number) out += `<span class="num">${escapeHtml(text)}</span>`;
      else if (ident) {
        const after = code.slice(match.index + ident.length);
        let className = '';
        if (C_TYPES.has(ident)) className = 'type';
        else if (C_KEYWORDS.has(ident)) className = 'kw';
        else if (/^[A-Z][A-Z0-9_]*$/.test(ident)) className = 'kw';
        else if (/^\s*\(/.test(after)) className = 'fn';
        out += className ? `<span class="${className}">${escapeHtml(ident)}</span>` : escapeHtml(ident);
      } else out += escapeHtml(text);
      last = match.index + text.length;
    }
    out += escapeHtml(code.slice(last));
    return out;
  }

  function highlightShell(code) {
    let out = '';
    const re = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w+.-]*)/g;
    let last = 0;
    for (const match of code.matchAll(re)) {
      out += escapeHtml(code.slice(last, match.index));
      const [text, comment, string, number, word] = match;
      if (comment) out += `<span class="comment">${escapeHtml(text)}</span>`;
      else if (string) out += `<span class="str">${escapeHtml(text)}</span>`;
      else if (number) out += `<span class="num">${escapeHtml(text)}</span>`;
      else if (word && SHELL_KEYWORDS.has(word)) out += `<span class="kw">${escapeHtml(word)}</span>`;
      else out += escapeHtml(text);
      last = match.index + text.length;
    }
    out += escapeHtml(code.slice(last));
    return out;
  }

  function highlightAsm(code) {
    let out = '';
    const re = /(;[^\n]*)|(\b(?:exit|lock|call|goto)\b)|(\b(?:0x[0-9a-fA-F]+|\d+)\b)/g;
    let last = 0;
    for (const match of code.matchAll(re)) {
      out += escapeHtml(code.slice(last, match.index));
      const [text, comment, keyword, number] = match;
      if (comment) out += `<span class="comment">${escapeHtml(text)}</span>`;
      else if (keyword) out += `<span class="kw">${escapeHtml(text)}</span>`;
      else if (number) out += `<span class="num">${escapeHtml(text)}</span>`;
      else out += escapeHtml(text);
      last = match.index + text.length;
    }
    out += escapeHtml(code.slice(last));
    return out;
  }

  function highlightCode(code, language) {
    const key = String(language || '').trim().toLowerCase();
    if (!code) return '';
    if (key === 'asm') return highlightAsm(code);
    if (['c', 'h', 'cpp', 'c++'].includes(key)) return highlightC(code);
    if (['bash', 'sh', 'shell', 'zsh'].includes(key)) return highlightShell(code);
    return escapeHtml(code);
  }

  function copyCode(button, code) {
    const text = code.textContent.replace(/\n$/, '');
    const flash = (label, done) => {
      clearTimeout(button._copyTimer);
      button.textContent = label;
      button.classList.toggle('done', done);
      button._copyTimer = setTimeout(() => {
        button.textContent = 'Copy';
        button.classList.remove('done');
      }, 1800);
    };
    const write = async () => {
      try {
        await navigator.clipboard.writeText(text);
        flash('Copied', true);
      } catch {
        if (text === code.textContent) {
          const selection = getSelection();
          selection.removeAllRanges();
          const range = document.createRange();
          range.selectNodeContents(code);
          selection.addRange(range);
          flash('Selected', false);
        } else {
          window.prompt('Copy code', text);
        }
      }
    };
    write();
  }

  function enhanceAlerts() {
    const labels = {
      NOTE: { className: 'note', label: 'Note' },
      TIP: { className: 'success', label: 'Tip' },
      IMPORTANT: { className: 'info', label: 'Important' },
      WARNING: { className: 'warning', label: 'Warning' },
      CAUTION: { className: 'error', label: 'Caution' },
    };
    for (const quote of [...article.querySelectorAll('blockquote')]) {
      if (quote.closest('.callout')) continue;
      const firstP = quote.querySelector(':scope > p');
      if (!firstP) continue;
      const match = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(firstP.textContent || '');
      if (!match) continue;
      const info = labels[match[1].toUpperCase()];
      let firstNode = firstP.firstChild;
      while (firstNode && (firstNode.nodeType !== Node.TEXT_NODE || !firstNode.nodeValue.trim())) {
        if (firstNode.nodeType === Node.ELEMENT_NODE) break;
        firstNode = firstNode.nextSibling;
      }
      if (!firstNode || firstNode.nodeType !== Node.TEXT_NODE) continue;
      firstNode.nodeValue = firstNode.nodeValue.replace(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i, '');
      if (!firstNode.nodeValue) firstNode.remove();
      const firstElement = firstP.firstElementChild;
      if (firstElement && firstElement.tagName === 'STRONG') {
        const strongText = (firstElement.textContent || '').trim();
        if (new RegExp(`^${info.label}:?$`, 'i').test(strongText)) {
          const next = firstElement.nextSibling;
          firstElement.remove();
          if (next && next.nodeType === Node.TEXT_NODE) next.nodeValue = next.nodeValue.replace(/^\s+/, '');
        }
      }
      const callout = document.createElement('div');
      callout.className = `callout ${info.className}`;
      for (const attribute of [...quote.attributes]) {
        if (attribute.name === 'class') continue;
        callout.setAttribute(attribute.name, attribute.value);
      }
      const label = document.createElement('b');
      label.textContent = info.label;
      callout.append(label);
      for (const node of [...firstP.childNodes]) callout.append(node);
      firstP.remove();
      for (const node of [...quote.childNodes]) callout.append(node);
      quote.replaceWith(callout);
    }
  }

  function fileNameForCode(raw, language) {
    const key = String(language || '').trim().toLowerCase();
    if (!['c', 'h', 'cpp', 'c++'].includes(key)) return '';
    if (raw.includes('#include <bpf/bpf.h>') && raw.includes('bpf_obj_get("/sys/fs/bpf/blocked")')) return 'filter.cpp';
    if (raw.includes('#include <bpf/bpf.h>') && raw.includes('bpf_object__open_file')) return 'main.cpp';
    if (raw.includes('#include <bpf/bpf.h>') && raw.includes('bpf_obj_get("/sys/fs/bpf/monitor_maps/packet_count")')) return 'main.cpp';
    if (raw.includes('Putting these includes after bpf includes')) return 'main.bpf.c';
    if (raw.includes('BPF_MAP_TYPE_ARRAY') && raw.includes('max_entries, 1') && raw.includes('__sync_fetch_and_add')) return 'main.bpf.c';
    if (raw.includes('#include <linux/bpf.h>') && raw.includes('SEC("xdp")') && raw.includes('char license[]') && !raw.includes('packet_count')) return 'main.bpf.c';
    return '';
  }

  function enhanceProse() {
    enhanceAlerts();
    for (const table of [...article.querySelectorAll('table')]) {
      if (table.closest('.scroll')) continue;
      const scroll = document.createElement('div');
      scroll.className = 'scroll';
      scroll.tabIndex = 0;
      table.replaceWith(scroll);
      scroll.append(table);
    }
    for (const pre of [...article.querySelectorAll('pre')]) {
      if (pre.closest('.code')) continue;
      const code = pre.querySelector('code');
      if (!code) continue;
      const match = /(?:^|\s)language-([\w+-]+)/.exec(code.className || '');
      const language = match ? match[1] : 'text';
      const output = OUTPUT_LANGUAGES.has(language.toLowerCase());
      const raw = code.textContent.replace(/\n$/, '');
      code.innerHTML = highlightCode(raw, language);
      const card = document.createElement('div');
      card.className = 'code';
      const bar = document.createElement('div');
      bar.className = 'bar';
      const filename = fileNameForCode(raw, language);
      const name = document.createElement('span');
      name.textContent = filename || proseLanguageLabel(language);
      bar.append(name);
      if (filename) {
        const languageName = document.createElement('span');
        languageName.textContent = proseLanguageLabel(language);
        bar.append(languageName);
      }
      if (!output) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'copy';
        button.textContent = 'Copy';
        button.setAttribute('aria-label', `Copy ${filename || proseLanguageLabel(language)}`);
        button.addEventListener('click', () => copyCode(button, code));
        bar.append(button);
      }
      pre.replaceWith(card);
      card.append(bar, pre);
    }
  }

  enhanceProse();

  // ---------------------------------------------------------------------------
  // Canvas drawing helpers.
  // ---------------------------------------------------------------------------

  const FONT = '"Inter", system-ui, sans-serif';
  const MONO = '"Commit Mono", ui-monospace, monospace';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, p) => a + (b - a) * p;

  function roundRect(ctx, x, y, w, h, radius = 4) {
    const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, splitLongWords = true) {
    const lines = [];
    for (const paragraph of String(text).split('\n')) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push('');
        continue;
      }
      let line = '';
      for (const word of words) {
        const pieces = [];
        if (splitLongWords && ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const character of word) {
            if (chunk && ctx.measureText(chunk + character).width > maxWidth) {
              pieces.push(chunk);
              chunk = character;
            } else {
              chunk += character;
            }
          }
          if (chunk) pieces.push(chunk);
        } else {
          pieces.push(word);
        }
        for (const piece of pieces) {
          const candidate = line ? `${line} ${piece}` : piece;
          if (line && ctx.measureText(candidate).width > maxWidth) {
            lines.push(line);
            line = piece;
          } else {
            line = candidate;
          }
        }
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function drawChip(ctx, tokens, text, x, y, options = {}) {
    const alpha = options.alpha ?? 1;
    if (alpha <= 0.01) return;
    const active = options.active ? 1 : 0;
    const fontSize = options.fontSize || 11;
    const fontFamily = options.mono === false ? FONT : MONO;
    const lineHeight = fontSize * 1.32;
    const lines = String(text).split('\n');
    const padX = options.padX ?? 5;
    const padY = options.padY ?? 3;
    ctx.save();
    ctx.font = `${options.weight || 400} ${fontSize}px ${fontFamily}`;
    const maxLine = Math.max(...lines.map(line => ctx.measureText(line).width));
    const width = maxLine + padX * 2;
    const height = lines.length * lineHeight + padY * 2;
    let left = options.align === 'left' ? x : options.align === 'right' ? x - width : x - width / 2;
    if (options.boundsWidth) left = clamp(left, 2, Math.max(2, options.boundsWidth - width - 2));
    const top = y - height / 2;
    ctx.globalAlpha = alpha;
    roundRect(ctx, left, top, width, height, 3);
    ctx.fillStyle = options.fill || tokens('surface');
    ctx.fill();
    ctx.globalAlpha = alpha * (options.borderAlpha ?? (active ? 1 : 0.75));
    ctx.strokeStyle = active ? (options.activeColor || tokens('teal')) : (options.borderColor || tokens('border'));
    ctx.lineWidth = active ? 1.4 : 1;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = active ? tokens('text') : (options.color || tokens('muted'));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, index) => {
      ctx.fillText(line, left + width / 2, top + padY + lineHeight * (index + 0.5));
    });
    ctx.restore();
  }

  function drawNode(ctx, tokens, box, options = {}) {
    const active = options.active || 0;
    const dim = options.dim || 0;
    const alpha = 1 - dim * 0.55;
    const sub = options.sub !== undefined ? options.sub : (box.sub ?? '');
    const subSize = options.subSize || box.subSize || (sub ? 10 : 0);
    const subColor = options.subColor || box.subColor;
    const reserveSub = Boolean(options.subReserve || box.subReserve || sub);
    if (alpha <= 0.01) return;
    const radius = box.radius ?? 4;
    ctx.save();
    ctx.globalAlpha = alpha;
    roundRect(ctx, box.x, box.y, box.w, box.h, radius);
    ctx.fillStyle = tokens('surface');
    ctx.fill();
    if (active > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.08 * active;
      ctx.fillStyle = tokens('teal');
      ctx.fill();
      ctx.restore();
    }
    roundRect(ctx, box.x, box.y, box.w, box.h, radius);
    ctx.strokeStyle = tokens('border');
    ctx.lineWidth = 1;
    ctx.stroke();
    if (box.gold) {
      roundRect(ctx, box.x, box.y, box.w, box.h, radius);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = tokens('gold');
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
    if (active > 0.01) {
      roundRect(ctx, box.x, box.y, box.w, box.h, radius);
      ctx.save();
      ctx.globalAlpha = alpha * active;
      ctx.strokeStyle = tokens('teal');
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.save();
      roundRect(ctx, box.x, box.y, box.w, box.h, radius);
      ctx.clip();
      ctx.fillStyle = tokens('teal');
      ctx.fillRect(box.x, box.y, 3, box.h);
      ctx.restore();
      ctx.restore();
    }

    const padX = box.padX ?? 8;
    const subReservedHeight = reserveSub ? subSize + 4 : 0;
    let fontSize = box.fontSize || 14;
    const maxWidth = Math.max(12, box.w - padX * 2);
    const maxTextHeight = Math.max(12, box.h - 8 - subReservedHeight);
    let lines;
    let lineHeight;
    for (; fontSize >= 9; fontSize -= 0.5) {
      ctx.font = `${box.fontWeight || 500} ${fontSize}px ${FONT}`;
      lines = wrapLines(ctx, box.label, maxWidth, false);
      lineHeight = fontSize * 1.22;
      if (lines.length * lineHeight <= maxTextHeight && Math.max(...lines.map(line => ctx.measureText(line).width)) <= maxWidth) break;
    }
    if (!lines || Math.max(...lines.map(line => ctx.measureText(line).width)) > maxWidth) {
      const fallbackFont = Math.max(9, fontSize);
      ctx.font = `${box.fontWeight || 500} ${fallbackFont}px ${FONT}`;
      lines = wrapLines(ctx, box.label, maxWidth, true);
      lineHeight = fallbackFont * 1.22;
      fontSize = fallbackFont;
    }
    if (!lines) {
      ctx.font = `500 12px ${FONT}`;
      lines = [box.label];
      lineHeight = 14;
    }
    const labelHeight = lines.length * lineHeight;
    const totalHeight = labelHeight + subReservedHeight;
    const startY = box.y + (box.h - totalHeight) / 2;
    ctx.fillStyle = tokens('text');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${box.fontWeight || 500} ${fontSize}px ${FONT}`;
    lines.forEach((line, index) => {
      ctx.fillText(line, box.x + box.w / 2, startY + lineHeight * (index + 0.5));
    });
    if (reserveSub) {
      let subFont = subSize;
      const subMax = Math.max(10, box.w - 10);
      const subText = sub;
      for (; subFont >= 8; subFont -= 0.5) {
        ctx.font = `400 ${subFont}px ${MONO}`;
        if (ctx.measureText(subText).width <= subMax) break;
      }
      ctx.font = `400 ${subFont}px ${MONO}`;
      ctx.fillStyle = subColor ? tokens(subColor) : tokens('muted');
      ctx.fillText(subText, box.x + box.w / 2, startY + labelHeight + 2 + subSize / 2);
    }
    ctx.restore();
  }

  function makeLine(x1, y1, x2, y2) {
    return { kind: 'line', p0: { x: x1, y: y1 }, p1: { x: x2, y: y2 } };
  }

  function makePoly(points) {
    return { kind: 'poly', points };
  }

  function makeQuad(p0, control, p1) {
    return { kind: 'quad', p0, control, p1 };
  }

  function connectionPoint(conn, u) {
    u = clamp(u, 0, 1);
    if (conn.kind === 'line') {
      return { x: lerp(conn.p0.x, conn.p1.x, u), y: lerp(conn.p0.y, conn.p1.y, u) };
    }
    if (conn.kind === 'quad') {
      const v = 1 - u;
      return {
        x: v * v * conn.p0.x + 2 * v * u * conn.control.x + u * u * conn.p1.x,
        y: v * v * conn.p0.y + 2 * v * u * conn.control.y + u * u * conn.p1.y,
      };
    }
    const segments = [];
    let total = 0;
    for (let index = 1; index < conn.points.length; index += 1) {
      const a = conn.points[index - 1];
      const b = conn.points[index];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      segments.push({ a, b, length });
      total += length;
    }
    let target = u * total;
    for (const segment of segments) {
      if (target <= segment.length || segment === segments[segments.length - 1]) {
        const ratio = segment.length ? target / segment.length : 0;
        return { x: lerp(segment.a.x, segment.b.x, ratio), y: lerp(segment.a.y, segment.b.y, ratio) };
      }
      target -= segment.length;
    }
    return conn.points[conn.points.length - 1];
  }

  function traceConnection(ctx, conn) {
    ctx.beginPath();
    if (conn.kind === 'line') {
      ctx.moveTo(conn.p0.x, conn.p0.y);
      ctx.lineTo(conn.p1.x, conn.p1.y);
    } else if (conn.kind === 'quad') {
      ctx.moveTo(conn.p0.x, conn.p0.y);
      ctx.quadraticCurveTo(conn.control.x, conn.control.y, conn.p1.x, conn.p1.y);
    } else {
      ctx.moveTo(conn.points[0].x, conn.points[0].y);
      for (let index = 1; index < conn.points.length; index += 1) {
        ctx.lineTo(conn.points[index].x, conn.points[index].y);
      }
    }
  }

  function drawArrowhead(ctx, conn, color, size, alpha) {
    if (alpha <= 0.01) return;
    const end = connectionPoint(conn, 1);
    const before = connectionPoint(conn, 0.94);
    const angle = Math.atan2(end.y - before.y, end.x - before.x);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - size * Math.cos(angle - 0.45), end.y - size * Math.sin(angle - 0.45));
    ctx.lineTo(end.x - size * Math.cos(angle + 0.45), end.y - size * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function strokeConnection(ctx, conn, color, alpha, width) {
    if (alpha <= 0.01) return;
    traceConnection(ctx, conn);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function drawConnection(ctx, tokens, conn, options = {}) {
    const baseAlpha = options.baseAlpha ?? 0.28;
    const baseColor = options.baseColor || tokens('muted');
    const overlay = options.overlay || 0;
    const overlayColor = options.overlayColor || tokens('teal');
    const width = options.width || 1.5;
    const arrow = options.arrow !== false;
    strokeConnection(ctx, conn, baseColor, baseAlpha, width);
    if (overlay > 0.01) strokeConnection(ctx, conn, overlayColor, overlay, width + 0.3);
    if (arrow) {
      drawArrowhead(ctx, conn, baseColor, 7, baseAlpha);
      if (overlay > 0.01) drawArrowhead(ctx, conn, overlayColor, 7, overlay);
    }
  }

  function drawConnectionDot(ctx, tokens, conn, progress, options = {}) {
    if (progress === null || progress === undefined || progress >= 0.999) return;
    const repeat = options.repeat || 1;
    const radius = options.radius || 3.4;
    const color = options.color || tokens('teal');
    const trail = options.trail !== false;
    for (let index = 0; index < repeat; index += 1) {
      let u = progress;
      if (repeat > 1) u = (progress + index / repeat) % 1;
      const point = connectionPoint(conn, u);
      const fade = options.fade === false ? 1 : Math.sin(Math.PI * clamp(u, 0, 1));
      const alpha = 0.25 + 0.75 * fade;
      if (trail && repeat === 1) {
        const tail = connectionPoint(conn, Math.max(0, progress - 0.08));
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = tokens('bg');
      ctx.fill();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius - 1, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPointer(ctx, tokens, address, options = {}) {
    const alpha = options.alpha ?? 1;
    if (alpha <= 0.01) return;
    const barBottom = options.barBottom;
    const rowY = options.y;
    const chipHeight = 18;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = options.active ? tokens('teal') : tokens('muted');
    ctx.lineWidth = options.active ? 1.5 : 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(address, barBottom);
    ctx.lineTo(address, rowY - chipHeight / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(address, barBottom, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = options.active ? tokens('teal') : tokens('muted');
    ctx.fill();
    ctx.restore();
    drawChip(ctx, tokens, options.label, options.x ?? address, rowY, {
      align: options.align || 'center',
      active: Boolean(options.active),
      alpha,
      fontSize: options.fontSize || 11,
      boundsWidth: options.boundsWidth,
      padY: 2.6,
    });
  }

  function mixValue(states, prevStep, step, p, getter) {
    const from = getter(states[clamp(prevStep, 0, states.length - 1)]) ? 1 : 0;
    const to = getter(states[clamp(step, 0, states.length - 1)]) ? 1 : 0;
    return lerp(from, to, p);
  }

  function syncStep(wrapper, controller, steps) {
    let localStep = Number(wrapper.dataset.reviewStep) || 0;
    const apply = value => {
      localStep = clamp(value, 0, steps - 1);
      wrapper.dataset.reviewStep = String(localStep);
    };
    apply(localStep);
    wrapper.querySelectorAll('[data-step]').forEach(button => {
      button.addEventListener('click', () => {
        const delta = Number(button.dataset.step);
        if (delta === 0) apply(0);
        else apply(localStep + delta);
      });
    });
    wrapper.addEventListener('preview:restore-step', event => {
      const requested = Number(event.detail?.step);
      if (!Number.isFinite(requested)) return;
      const target = clamp(Math.round(requested), 0, steps - 1);
      controller.goTo(target);
      apply(target);
    });
  }

  function ensureAspect(canvas, width, desired) {
    const key = String(desired);
    if (canvas.dataset.aspect === key) return true;
    if (!width) return false;
    canvas.dataset.aspect = key;
    canvas.style.aspectRatio = key;
    return false;
  }

  function steppedDiagram(wrapperId, options) {
    const wrapper = document.getElementById(wrapperId);
    if (!wrapper) return;
    const canvas = wrapper.querySelector('canvas');
    const aspectFor = options.aspectFor || (() => 1.6);
    const draw = options.draw;
    const initialWidth = canvas.clientWidth || wrapper.clientWidth - 2;
    const initialRatio = aspectFor(initialWidth);
    canvas.dataset.aspect = String(initialRatio);
    const controller = Blog.createCanvas(canvas, {
      mode: 'stepped',
      steps: options.steps,
      labels: options.labels,
      descriptions: options.descriptions,
      ratio: initialRatio,
      duration: options.duration || 240,
      draw(ctx, state) {
        wrapper.dataset.reviewStep = String(state.step);
        if (!ensureAspect(canvas, state.width, aspectFor(state.width))) return;
        draw(ctx, state);
      },
    });
    syncStep(wrapper, controller, options.steps);
  }

  function staticDiagram(wrapperId, options) {
    const wrapper = document.getElementById(wrapperId);
    if (!wrapper) return;
    const canvas = wrapper.querySelector('canvas');
    const aspectFor = options.aspectFor || (() => 1.6);
    const initialWidth = canvas.clientWidth || wrapper.clientWidth - 2;
    const initialRatio = aspectFor(initialWidth);
    canvas.dataset.aspect = String(initialRatio);
    Blog.createCanvas(canvas, {
      mode: 'static',
      steps: 1,
      labels: options.labels || ['Diagram'],
      ratio: initialRatio,
      draw(ctx, state) {
        if (!ensureAspect(canvas, state.width, aspectFor(state.width))) return;
        options.draw(ctx, state);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 1. Where eBPF sits.
  // ---------------------------------------------------------------------------

  const OVERVIEW_STATES = [
    { active: [], dim: [] },
    { active: ['user', 'maps'], dim: [], conn: ['create'], labels: { create: 'Create' } },
    { active: ['user', 'program'], dim: [], conn: ['load'] },
    { active: ['user', 'hook', 'program'], dim: [], conn: ['attach'], labels: { attach: 'Attached' } },
    { active: ['hook', 'program'], dim: ['user', 'maps'], conn: ['invoke'], repeat: 3 },
    { active: ['program', 'maps'], dim: [], conn: ['writeK'] },
    { active: ['program', 'maps'], dim: [], conn: ['readK'] },
    { active: ['user', 'maps'], dim: [], conn: ['readU'] },
    { active: ['user', 'maps'], dim: [], conn: ['create'], labels: { create: 'Write' } },
    { active: ['user', 'program', 'hook', 'maps'], dim: [], conn: [], showAll: true },
  ];

  const OVERVIEW_LABELS = [
    'Overview', 'Create maps', 'Load program', 'Attach to hook', 'Invoke program',
    'Write to map', 'Read from map', 'Userspace read', 'Userspace write', 'Combined view',
  ];

  const OVERVIEW_DESCRIPTIONS = [
    'There are four things we are interested in. Our userspace program, the eBPF program, a kernel hook and eBPF maps.',
    'Our userspace program asks the kernel to create the maps required by our eBPF program.',
    'Our userspace program submits the compiled eBPF bytecode to the kernel. The kernel verifies the program before allowing it to execute.',
    'Our userspace program attaches the loaded eBPF program to a kernel hook. This determines when our program will execute.',
    'Whenever the corresponding event occurs, the kernel invokes our eBPF program. Notice how our userspace program is no longer involved in this process.',
    'During execution, our eBPF program can store information in a map. This information remains available after the program returns.',
    'On subsequent invocations, our eBPF program can retrieve the information stored in the map.',
    'Our userspace program can also read from the same map. This allows it to retrieve information collected inside the kernel.',
    'Communication works in both directions. Our userspace program can update a map to provide new information or configuration to the eBPF program.',
    'Putting everything together, userspace manages the eBPF program, the kernel executes it, and maps allow both sides to exchange information and maintain state.',
  ];

  function overviewGeometry(W, H) {
    const narrow = W < 620;
    const connections = {};
    if (!narrow) {
      const padX = Math.max(16, W * 0.025);
      const padY = Math.max(12, H * 0.04);
      const boxH = clamp(H * 0.14, 42, 54);
      const userW = clamp(W * 0.24, 170, 250);
      const user = { x: (W - userW) / 2, y: H * 0.11, w: userW, h: boxH, label: 'Userspace program' };
      const boundaryY = H * 0.34;
      const gap = Math.max(64, W * 0.07);
      const boxW = clamp((W - 2 * padX - 2 * gap) / 3, 120, 230);
      const total = 3 * boxW + 2 * gap;
      const kx = (W - total) / 2;
      const ky = H * 0.62;
      const hook = { x: kx, y: ky, w: boxW, h: boxH, label: 'Kernel Hook' };
      const program = { x: kx + boxW + gap, y: ky, w: boxW, h: boxH, label: 'eBPF program' };
      const maps = { x: kx + 2 * (boxW + gap), y: ky, w: boxW, h: boxH, label: 'eBPF Maps' };
      const half = H * 0.5;
      // Connections
      connections.load = makeLine(user.x + user.w * 0.5, user.y + user.h, program.x + program.w * 0.5, program.y);
      const attachY = ky + boxH * 0.34;
      const invokeY = ky + boxH * 0.68;
      connections.attach = makeLine(hook.x + hook.w, attachY, program.x, attachY);
      connections.invoke = makeLine(hook.x + hook.w, invokeY, program.x, invokeY);
      connections.writeK = makeLine(program.x + program.w, attachY, maps.x, attachY);
      connections.readK = makeLine(maps.x, invokeY, program.x + program.w, invokeY);
      const userRight = user.x + user.w;
      const createEndX = maps.x + maps.w * 0.36;
      const createStartY = user.y + user.h * 0.72;
      connections.create = makePoly([
        { x: userRight, y: createStartY },
        { x: createEndX, y: createStartY },
        { x: createEndX, y: maps.y },
      ]);
      const readStartX = maps.x + maps.w * 0.72;
      const readEndY = user.y + user.h * 0.28;
      connections.readU = makePoly([
        { x: readStartX, y: maps.y },
        { x: readStartX, y: readEndY },
        { x: userRight, y: readEndY },
      ]);
      const labels = {
        load: { x: user.x + user.w * 0.5 + 12, y: lerp(user.y + user.h, program.y, 0.5), align: 'left' },
        attach: { x: (hook.x + hook.w + program.x) / 2, y: attachY - 15, align: 'center' },
        invoke: { x: (hook.x + hook.w + program.x) / 2, y: invokeY + 15, align: 'center' },
        writeK: { x: (program.x + program.w + maps.x) / 2, y: attachY - 15, align: 'center' },
        readK: { x: (program.x + program.w + maps.x) / 2, y: invokeY + 15, align: 'center' },
        create: { x: createEndX - 12, y: lerp(createStartY, maps.y, 0.46), align: 'right' },
        readU: { x: readStartX + 12, y: lerp(readEndY, maps.y, 0.72), align: 'left' },
      };
      return {
        narrow, padX, padY, user, boundaryY, hook, program, maps, connections, labels,
        regionUser: { x: padX, y: padY + 2 },
        regionKernel: { x: padX, y: boundaryY + 18 },
        fontSize: 14, monoSize: 11, labelSize: 11,
      };
    }

    const pad = W < 380 ? 12 : 14;
    const boxH = clamp(H * 0.085, 34, 44);
    const userW = Math.min(W * 0.58, 200);
    const user = { x: (W - userW) / 2, y: pad + 20, w: userW, h: boxH, label: 'Userspace program' };
    const boundaryY = user.y + user.h + (W < 380 ? 14 : 18);
    const boxW = Math.min(W * 0.52, 190);
    const kx = (W - boxW) / 2;
    const top = boundaryY + 24;
    const bottom = H - pad;
    let gap = (bottom - top - 3 * boxH) / 2;
    gap = Math.max(36, Math.min(gap, 90));
    const stackH = 3 * boxH + 2 * gap;
    const startY = top + Math.max(0, (bottom - top - stackH) / 2);
    const hook = { x: kx, y: startY, w: boxW, h: boxH, label: 'Kernel Hook' };
    const program = { x: kx, y: startY + boxH + gap, w: boxW, h: boxH, label: 'eBPF program' };
    const maps = { x: kx, y: startY + 2 * (boxH + gap), w: boxW, h: boxH, label: 'eBPF Maps' };
    const cx = W / 2;
    const railL = pad + 6;
    const railR1 = W - pad - 8;
    const railR2 = W - pad - 24;

    connections.load = makePoly([
      { x: user.x, y: user.y + user.h * 0.45 },
      { x: railL, y: user.y + user.h * 0.45 },
      { x: railL, y: program.y + program.h * 0.35 },
      { x: program.x, y: program.y + program.h * 0.35 },
    ]);
    connections.create = makePoly([
      { x: user.x + user.w, y: user.y + user.h * 0.38 },
      { x: railR1, y: user.y + user.h * 0.38 },
      { x: railR1, y: maps.y + maps.h * 0.35 },
      { x: maps.x + maps.w, y: maps.y + maps.h * 0.35 },
    ]);
    connections.readU = makePoly([
      { x: maps.x + maps.w, y: maps.y + maps.h * 0.68 },
      { x: railR2, y: maps.y + maps.h * 0.68 },
      { x: railR2, y: user.y + user.h * 0.68 },
      { x: user.x + user.w, y: user.y + user.h * 0.68 },
    ]);
    const attachX = cx - 18;
    const invokeX = cx + 18;
    connections.attach = makeLine(attachX, hook.y + hook.h, attachX, program.y);
    connections.invoke = makeLine(invokeX, hook.y + hook.h, invokeX, program.y);
    connections.writeK = makeLine(attachX, program.y + program.h, attachX, maps.y);
    connections.readK = makeLine(invokeX, maps.y, invokeX, program.y + program.h);
    const midHookProgram = (hook.y + hook.h + program.y) / 2;
    const midProgramMaps = (program.y + program.h + maps.y) / 2;
    const labels = {
      load: { x: railL + 9, y: midHookProgram, align: 'left' },
      attach: { x: cx - 58, y: midHookProgram, align: 'center' },
      invoke: { x: cx + 58, y: midHookProgram, align: 'center' },
      writeK: { x: cx - 58, y: midProgramMaps, align: 'center' },
      readK: { x: cx + 58, y: midProgramMaps, align: 'center' },
      create: { x: railR2 - 10, y: boundaryY + (hook.y - boundaryY) * 0.45, align: 'right' },
      readU: { x: railR2 - 10, y: hook.y + hook.h + 14, align: 'right' },
    };
    return {
      narrow, padX: pad, padY: pad, user, boundaryY, hook, program, maps, connections, labels,
      regionUser: { x: pad, y: pad + 10 },
      regionKernel: { x: pad, y: boundaryY + 14 },
      fontSize: 12.5, monoSize: 10.5, labelSize: 10,
    };
  }

  const OVERVIEW_BASE_LABELS = {
    attach: 'Attach', invoke: 'Invoke', load: 'Load', create: 'Create /\nWrite',
    writeK: 'Write', readK: 'Read', readU: 'Read',
  };

  function drawOverview(ctx, state) {
    const t = state.tokens;
    const W = state.width;
    const H = state.height;
    if (!W || !H) return;
    const geo = overviewGeometry(W, H);
    const fromStep = clamp(state.previousStep, 0, OVERVIEW_STATES.length - 1);
    const toStep = clamp(state.step, 0, OVERVIEW_STATES.length - 1);
    const p = state.transitionProgress;
    const from = OVERVIEW_STATES[fromStep];
    const to = OVERVIEW_STATES[toStep];
    const has = (list, key) => (list || []).includes(key);
    const activeOf = key => lerp(has(from.active, key) ? 1 : 0, has(to.active, key) ? 1 : 0, p);
    const dimOf = key => lerp(has(from.dim, key) ? 1 : 0, has(to.dim, key) ? 1 : 0, p);
    const showAll = lerp(from.showAll ? 1 : 0, to.showAll ? 1 : 0, p);
    const attachPersist = step => step >= 3 ? 1 : 0;
    const persist = lerp(attachPersist(fromStep), attachPersist(toStep), p);
    const activeConn = key => lerp(has(from.conn, key) ? 1 : 0, has(to.conn, key) ? 1 : 0, p);

    // Region boundaries and labels.
    ctx.save();
    ctx.font = `400 ${geo.labelSize}px ${MONO}`;
    ctx.fillStyle = t('muted');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Userspace', geo.regionUser.x, geo.regionUser.y);
    ctx.fillText('Kernel Space', geo.regionKernel.x, geo.regionKernel.y);
    ctx.strokeStyle = t('border');
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(geo.padX, geo.boundaryY);
    ctx.lineTo(W - geo.padX, geo.boundaryY);
    ctx.stroke();
    ctx.restore();

    // Connections.
    const connNames = ['attach', 'invoke', 'load', 'create', 'writeK', 'readK', 'readU'];
    for (const name of connNames) {
      const conn = geo.connections[name];
      if (!conn) continue;
      const active = activeConn(name);
      let baseAlpha = 0.3;
      if (name === 'attach') baseAlpha = lerp(0.3, 0.7, persist);
      baseAlpha = lerp(baseAlpha, 0.66, showAll);
      const isAttach = name === 'attach';
      drawConnection(ctx, t, conn, {
        baseAlpha,
        baseColor: isAttach && persist > 0.05 ? t('text') : t('muted'),
        overlay: active,
        width: 1.5,
        arrow: !isAttach,
      });
    }

    // Nodes.
    const nodeStyle = key => ({ active: activeOf(key), dim: dimOf(key) });
    drawNode(ctx, t, geo.user, { ...nodeStyle('user'), fontSize: geo.fontSize });
    drawNode(ctx, t, geo.hook, { ...nodeStyle('hook'), fontSize: geo.fontSize });
    drawNode(ctx, t, geo.program, { ...nodeStyle('program'), fontSize: geo.fontSize });
    drawNode(ctx, t, geo.maps, { ...nodeStyle('maps'), fontSize: geo.fontSize });

    // Moving dots: only animate connections active in the destination step.
    if (state.transitionProgress < 0.999) {
      for (const name of connNames) {
        if (!has(to.conn, name) || !geo.connections[name]) continue;
        const repeat = name === 'invoke' ? (to.repeat || 1) : 1;
        drawConnectionDot(ctx, t, geo.connections[name], state.transitionProgress, {
          repeat,
          fade: repeat > 1 ? false : true,
        });
      }
    }

    // Labels.
    for (const name of connNames) {
      const anchor = geo.labels[name];
      if (!anchor) continue;
      const active = activeConn(name);
      let baseAlpha = 0.58;
      if (name === 'attach') baseAlpha = lerp(0.58, 0.85, persist);
      baseAlpha = lerp(baseAlpha, 0.95, showAll);
      const alpha = Math.max(baseAlpha, active);
      const text = (to.labels && to.labels[name]) || OVERVIEW_BASE_LABELS[name];
      drawChip(ctx, t, text, anchor.x, anchor.y, {
        align: anchor.align,
        active: active > 0.35,
        alpha,
        fontSize: geo.labelSize,
        boundsWidth: W,
        padY: 2.5,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Where XDP sits (static diagram).
  // ---------------------------------------------------------------------------

  function drawXdpPlacement(ctx, state) {
    const t = state.tokens;
    const W = state.width;
    const H = state.height;
    if (!W || !H) return;
    const narrow = W < 560;
    const padX = narrow ? 10 : 22;
    const padY = narrow ? 10 : 16;
    const gapX = narrow ? Math.max(4, W * 0.012) : Math.max(14, W * 0.03);
    const boxW = (W - 2 * padX - 3 * gapX) / 4;
    const boxH = clamp(H * 0.25, 40, 54);
    const topY = padY;
    const bottomY = H - padY - boxH;
    const cols = [0, 1, 2, 3].map(index => padX + index * (boxW + gapX));
    const padXBox = narrow ? 3 : 8;
    const top = [
      { x: cols[0], y: topY, w: boxW, h: boxH, padX: padXBox, label: 'Network Interface' },
      { x: cols[1], y: topY, w: boxW, h: boxH, padX: padXBox, label: 'Network Driver' },
      { x: cols[2], y: topY, w: boxW, h: boxH, padX: padXBox, label: 'XDP Hook' },
      { x: cols[3], y: topY, w: boxW, h: boxH, padX: padXBox, label: 'eBPF Program', gold: true },
    ];
    const bottom = [
      { x: cols[0], y: bottomY, w: boxW, h: boxH, padX: padXBox, label: 'Userspace Application' },
      { x: cols[1], y: bottomY, w: boxW, h: boxH, padX: padXBox, label: 'Networking Stack' },
      { x: cols[2], y: bottomY, w: boxW, h: boxH, padX: padXBox, label: 'sk_buff allocation' },
    ];
    const style = { baseAlpha: 0.9, baseColor: t('muted'), width: 1.4 };
    const midY = box => box.y + box.h / 2;
    const right = box => box.x + box.w;
    const left = box => box.x;
    drawConnection(ctx, t, makeLine(right(top[0]), midY(top[0]), left(top[1]), midY(top[1])), { ...style, arrow: true });
    drawConnection(ctx, t, makeLine(right(top[1]), midY(top[1]), left(top[2]), midY(top[2])), { ...style, arrow: true });
    drawConnection(ctx, t, makeLine(right(top[2]), midY(top[2]), left(top[3]), midY(top[3])), { ...style, arrow: false });
    drawConnection(ctx, t, makeLine(top[2].x + top[2].w / 2, top[2].y + top[2].h, bottom[2].x + bottom[2].w / 2, bottom[2].y), { ...style, arrow: true });
    drawConnection(ctx, t, makeLine(left(bottom[2]), midY(bottom[2]), right(bottom[1]), midY(bottom[1])), { ...style, arrow: true });
    drawConnection(ctx, t, makeLine(left(bottom[1]), midY(bottom[1]), right(bottom[0]), midY(bottom[0])), { ...style, arrow: true });
    const fontSize = narrow ? 10.5 : 13.5;
    drawNode(ctx, t, top[0], { fontSize });
    drawNode(ctx, t, top[1], { fontSize });
    drawNode(ctx, t, top[2], { active: 1, fontSize });
    drawNode(ctx, t, top[3], { fontSize });
    drawNode(ctx, t, bottom[0], { fontSize });
    drawNode(ctx, t, bottom[1], { fontSize });
    drawNode(ctx, t, bottom[2], { fontSize });
  }

  // ---------------------------------------------------------------------------
  // 3. Accessing packet data.
  // ---------------------------------------------------------------------------

  const PACKET_LABELS = ['Packet bounds', 'Ethernet header', 'EtherType field', 'Next header'];
  const PACKET_DESCRIPTIONS = [
    'The packet spans from data to data_end.',
    'We interpret the first 14 bytes of the packet as a struct ethhdr.',
    'The EtherType field is at bytes 12 and 13: 0x08 and 0x00.',
    'Adding one to eth advances the pointer by sizeof(struct ethhdr) bytes.',
  ];

  function packetGeometry(W, H) {
    const narrow = W < 720;
    const pad = narrow ? (W < 380 ? 12 : 14) : 22;
    const barH = narrow ? (W < 380 ? 58 : 62) : 64;
    const payloadWeight = 10;
    const totalWeight = 6 + 6 + 2 + payloadWeight;
    const barW = narrow ? W - 2 * pad : Math.min(W - 2 * pad, 880);
    const barX = (W - barW) / 2;
    let widths;
    if (narrow) {
      widths = [barW * 0.26, barW * 0.26, barW * 0.22, barW * 0.26];
    } else {
      const destW = barW * 6 / totalWeight;
      const sourceW = barW * 6 / totalWeight;
      const etherW = Math.max(barW * 2 / totalWeight, 62);
      widths = [destW, sourceW, etherW, barW - destW - sourceW - etherW];
    }
    const fields = ['dest', 'source', 'ether', 'payload'].map((key, index) => ({
      key,
      x: barX + widths.slice(0, index).reduce((sum, value) => sum + value, 0),
      w: widths[index],
    }));
    const topSpace = narrow ? 88 : 104;
    const bottomSpace = narrow ? 82 : 86;
    const contentH = topSpace + barH + bottomSpace;
    const top = Math.max(pad, (H - contentH) / 2);
    const barY = top + topSpace;
    const barBottom = barY + barH;
    const row1 = barBottom + (narrow ? 32 : 38);
    const row2 = row1 + (narrow ? 24 : 28);
    const ether = fields[2];
    const etherMid = ether.x + ether.w / 2;
    return {
      narrow, twoLine: narrow && barW < 360, pad, barH, barW, barX, barY, barBottom, widths, fields,
      row1, row2, ether, etherMid,
      fontSize: narrow ? 11 : 13, bytesSize: narrow ? 9.5 : 11, labelSize: narrow ? 10 : 11,
      payloadWeight, totalWeight,
    };
  }

  function drawPacketData(ctx, state) {
    const t = state.tokens;
    const W = state.width;
    const H = state.height;
    if (!W || !H) return;
    const geo = packetGeometry(W, H);
    const from = clamp(state.previousStep, 0, 3);
    const to = clamp(state.step, 0, 3);
    const p = state.transitionProgress;
    const amount = (fromStep, toStep, key) => lerp(fromStep === key ? 1 : 0, toStep === key ? 1 : 0, p);
    const first14 = amount(from, to, 1);
    const etherHi = amount(from, to, 2);
    const expressionAlpha = etherHi;
    const ethVisible = lerp(from >= 1 ? 1 : 0, to >= 1 ? 1 : 0, p);
    const ethPlusVisible = lerp(from >= 3 ? 1 : 0, to >= 3 ? 1 : 0, p);
    const ethActive = ethVisible;
    const ethPlusActive = to >= 3 ? 1 : 0;
    const dataAlpha = Math.max(lerp(1, 1, p), 0);
    const bar = { x: geo.barX, y: geo.barY, w: geo.barW, h: geo.barH };

    // Packet memory bar.
    ctx.save();
    roundRect(ctx, bar.x, bar.y, bar.w, bar.h, 4);
    ctx.fillStyle = t('surface');
    ctx.fill();
    ctx.restore();

    // Highlight for the first 14 bytes (destination, source, EtherType).
    if (first14 > 0.01) {
      const etherEdge = geo.ether.x + geo.ether.w;
      ctx.save();
      ctx.globalAlpha = first14 * 0.10;
      ctx.fillStyle = t('teal');
      roundRect(ctx, bar.x, bar.y, etherEdge - bar.x, bar.h, 4);
      ctx.fill();
      ctx.globalAlpha = first14;
      ctx.strokeStyle = t('teal');
      ctx.lineWidth = 1.5;
      roundRect(ctx, bar.x, bar.y, etherEdge - bar.x, bar.h, 4);
      ctx.stroke();
      ctx.restore();
    }
    if (etherHi > 0.01) {
      ctx.save();
      ctx.globalAlpha = etherHi * 0.12;
      ctx.fillStyle = t('teal');
      roundRect(ctx, geo.ether.x, bar.y, geo.ether.w, bar.h, 3);
      ctx.fill();
      ctx.globalAlpha = etherHi;
      ctx.strokeStyle = t('teal');
      ctx.lineWidth = 1.5;
      roundRect(ctx, geo.ether.x, bar.y, geo.ether.w, bar.h, 3);
      ctx.stroke();
      ctx.restore();
    }

    // Field separators and labels.
    const destLines = geo.twoLine ? ['Destination', 'MAC'] : ['Destination MAC'];
    const sourceLines = geo.twoLine ? ['Source', 'MAC'] : ['Source MAC'];
    const fieldContent = {
      dest: { lines: destLines, bytes: '6 bytes' },
      source: { lines: sourceLines, bytes: '6 bytes' },
      ether: { lines: ['EtherType'], bytes: '2 bytes' },
      payload: { lines: ['Payload'], bytes: '' },
    };
    for (const field of geo.fields) {
      ctx.save();
      ctx.strokeStyle = t('border');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(field.x + field.w, bar.y + 1);
      ctx.lineTo(field.x + field.w, bar.y + bar.h - 1);
      ctx.stroke();
      ctx.restore();
      const content = fieldContent[field.key];
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let font = geo.fontSize;
      for (; font >= 9; font -= 0.5) {
        ctx.font = `500 ${font}px ${FONT}`;
        if (Math.max(...content.lines.map(line => ctx.measureText(line).width)) <= field.w - 8) break;
      }
      ctx.fillStyle = t('text');
      const lineH = font * 1.15;
      const totalLines = content.lines.length;
      const bytesH = content.bytes ? geo.bytesSize + 3 : 0;
      const blockH = totalLines * lineH + bytesH;
      const start = bar.y + (bar.h - blockH) / 2;
      content.lines.forEach((line, index) => {
        ctx.fillText(line, field.x + field.w / 2, start + lineH * (index + 0.5));
      });
      if (content.bytes) {
        ctx.font = `400 ${geo.bytesSize}px ${MONO}`;
        ctx.fillStyle = t('muted');
        ctx.fillText(content.bytes, field.x + field.w / 2, start + totalLines * lineH + 2 + geo.bytesSize / 2);
      }
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = t('border');
    ctx.lineWidth = 1;
    roundRect(ctx, bar.x, bar.y, bar.w, bar.h, 4);
    ctx.stroke();
    ctx.restore();

    // EtherType expression and byte values (step 2).
    if (expressionAlpha > 0.01) {
      const chipH = geo.narrow ? 21 : 24;
      const byteY = bar.y - (geo.narrow ? 40 : 48);
      const byteW = geo.ether.w / 2;
      const values = ['0x08', '0x00'];
      values.forEach((value, index) => {
        const x = geo.ether.x + byteW * index + byteW / 2;
        ctx.save();
        ctx.globalAlpha = expressionAlpha;
        roundRect(ctx, x - byteW / 2 + 2, byteY - chipH / 2, byteW - 4, chipH, 3);
        ctx.fillStyle = t('surface');
        ctx.fill();
        ctx.strokeStyle = t('teal');
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = t('text');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let font = geo.narrow ? 10.5 : 12;
        for (; font >= 8; font -= 0.5) {
          ctx.font = `400 ${font}px ${MONO}`;
          if (ctx.measureText(value).width <= byteW - 8) break;
        }
        ctx.fillText(value, x, byteY + 0.5);
        ctx.strokeStyle = t('teal');
        ctx.globalAlpha = expressionAlpha * 0.7;
        ctx.beginPath();
        ctx.moveTo(x, byteY + chipH / 2);
        ctx.lineTo(x, bar.y);
        ctx.stroke();
        ctx.restore();
      });
      drawChip(ctx, t, 'eth->h_proto', geo.etherMid, bar.y - (geo.narrow ? 72 : 84), {
        align: 'center',
        alpha: expressionAlpha,
        active: true,
        fontSize: geo.narrow ? 12 : 13,
        boundsWidth: W,
        padX: 7,
        padY: 4,
      });
    }

    // Pointers below the bar.
    const pointerFont = geo.narrow ? 10.5 : 12;
    drawPointer(ctx, t, geo.barX, {
      label: 'data', x: geo.barX, y: geo.row1, align: 'left', barBottom: geo.barBottom,
      alpha: dataAlpha, active: false, fontSize: pointerFont, boundsWidth: W,
    });
    drawPointer(ctx, t, geo.barX + geo.barW, {
      label: 'data_end', x: geo.barX + geo.barW, y: geo.row1, align: 'right', barBottom: geo.barBottom,
      alpha: 1, active: false, fontSize: pointerFont, boundsWidth: W,
    });
    drawPointer(ctx, t, geo.barX, {
      label: 'eth', x: geo.barX, y: geo.row2, align: 'left', barBottom: geo.barBottom,
      alpha: ethVisible, active: ethActive > 0.5, fontSize: pointerFont, boundsWidth: W,
    });
    drawPointer(ctx, t, geo.ether.x + geo.ether.w, {
      label: 'eth + 1', x: geo.ether.x + geo.ether.w, y: geo.row2, align: 'center', barBottom: geo.barBottom,
      alpha: ethPlusVisible, active: ethPlusActive > 0.5, fontSize: pointerFont, boundsWidth: W,
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Accessing the IPv4 header.
  // ---------------------------------------------------------------------------

  const IPV4_LABELS = ['Ethernet header', 'eth + 1', 'IP header pointer', 'IPv4 fields'];
  const IPV4_DESCRIPTIONS = [
    'eth points to offset 0. data_end sits at the end of the packet.',
    'eth + 1 points to offset 14, the start of the IPv4 header.',
    'ip points to the same address as eth + 1.',
    'The protocol field sits at byte offset 9 inside the IPv4 header.',
  ];

  const IPV4_FIELDS = [
    ['Version / IHL', '0'],
    ['DSCP / ECN', '1'],
    ['Total Length', '2–3'],
    ['Identification', '4–5'],
    ['Flags / Frag Offset', '6–7'],
    ['TTL', '8'],
    ['Protocol', '9'],
    ['Checksum', '10–11'],
    ['Source Address', '12–15'],
    ['Destination Address', '16–19'],
  ];

  function ipv4Geometry(W, H) {
    const narrow = W < 620;
    const pad = narrow ? 10 : 18;
    const barW = narrow ? W - 2 * pad : Math.min(W - 2 * pad, 880);
    const barX = (W - barW) / 2;
    const barH = narrow ? 44 : 56;
    const weights = [14, 20, 12];
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map(weight => barW * weight / total);
    const ethX = barX;
    const ethW = widths[0];
    const ipX = barX + widths[0];
    const ipW = widths[1];
    const payloadX = ipX + widths[1];
    const payloadW = widths[2];
    const barY = narrow ? 14 : 16;
    const barBottom = barY + barH;
    const row1 = barBottom + (narrow ? 22 : 24);
    const row2 = row1 + (narrow ? 20 : 22);
    const codeFont = narrow ? 10 : 12;
    const codeMaxWidth = W - 2 * pad - 20;
    const codeLines = IPV4_CODE_LINES(codeFont, codeMaxWidth);
    const codeLineH = codeFont * 1.35;
    const codeH = codeLines.length * codeLineH + 8;
    const codeY = row2 + (narrow ? 14 : 16);
    const panelY = codeY + codeH + (narrow ? 6 : 8);
    const panelBottom = H - pad;
    const panelH = Math.max(60, panelBottom - panelY);
    const columns = W >= 315 ? 2 : 1;
    const rowsPerCol = Math.ceil(IPV4_FIELDS.length / columns);
    const headerH = narrow ? 16 : 20;
    const rowH = (panelH - headerH - 8) / rowsPerCol;
    const panelFont = narrow ? (columns === 2 ? 9.8 : 10.5) : 12;
    return {
      narrow, pad, barW, barX, barH, barY, barBottom, widths, ethX, ethW, ipX, ipW, payloadX, payloadW,
      row1, row2, codeFont, codeLineH, codeH, codeY, panelY, panelBottom, panelH, columns, rowsPerCol,
      headerH, rowH, fontSize: narrow ? 10.5 : 13, bytesSize: narrow ? 8.5 : 10.5,
      pointerFont: narrow ? 10 : 12, labelSize: narrow ? 9.5 : 11,
      panelFont, offsetFont: columns === 2 && narrow ? 8.3 : panelFont - 1,
    };
  }

  let measureCanvas;
  function measureContext() {
    if (!measureCanvas) measureCanvas = document.createElement('canvas');
    return measureCanvas.getContext('2d');
  }
  function ctxMeasureCode(font, maxWidth) {
    const ctx = measureContext();
    ctx.font = `400 ${font}px ${MONO}`;
    return wrapLines(ctx, 'struct iphdr *ip = (void *)(eth + 1);', maxWidth);
  }
  function IPV4_CODE_LINES(font, maxWidth) {
    return ctxMeasureCode(font, maxWidth);
  }

  function drawIpv4(ctx, state) {
    const t = state.tokens;
    const W = state.width;
    const H = state.height;
    if (!W || !H) return;
    const geo = ipv4Geometry(W, H);
    const from = clamp(state.previousStep, 0, 3);
    const to = clamp(state.step, 0, 3);
    const p = state.transitionProgress;
    const at = key => lerp(from === key ? 1 : 0, to === key ? 1 : 0, p);
    const visibleSince = (prevValue, value) => lerp(prevValue ? 1 : 0, value ? 1 : 0, p);
    const ethHi = at(0);
    const ipStartHi = at(1);
    const ipHi = at(2);
    const panelP = to === 3 ? (from === 3 ? 1 : p) : (from === 3 ? 1 - p : 0);
    const ethPlusVisible = visibleSince(from >= 1, to >= 1);
    const ipVisible = visibleSince(from >= 2, to >= 2);
    const ethPlusActive = to === 1 || to === 2 || to === 3;
    const ipActive = to === 2 || to === 3;
    const hasCode = step => step === 2 || step === 3;
    const codeAlpha = lerp(hasCode(from) ? 1 : 0, hasCode(to) ? 1 : 0, p);
    const codeText = to === 3 ? 'ip->protocol' : (to === 2 ? 'struct iphdr *ip = (void *)(eth + 1);' : (from === 3 ? 'ip->protocol' : 'struct iphdr *ip = (void *)(eth + 1);'));

    // Memory bar.
    ctx.save();
    roundRect(ctx, geo.barX, geo.barY, geo.barW, geo.barH, 4);
    ctx.fillStyle = t('surface');
    ctx.fill();
    ctx.restore();

    const segment = (x, w, key, lines, bytes) => {
      ctx.save();
      ctx.strokeStyle = t('border');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + w, geo.barY + 1);
      ctx.lineTo(x + w, geo.barY + geo.barH - 1);
      ctx.stroke();
      ctx.restore();
      const highlight = key === 'eth' ? ethHi : key === 'ip' ? Math.max(ipStartHi, ipHi * 0.55) : 0;
      if (highlight > 0.01) {
        ctx.save();
        ctx.globalAlpha = highlight * 0.10;
        ctx.fillStyle = t('teal');
        roundRect(ctx, x, geo.barY, w, geo.barH, key === 'ip' ? 0 : 4);
        ctx.fill();
        ctx.globalAlpha = highlight;
        ctx.strokeStyle = t('teal');
        ctx.lineWidth = 1.5;
        roundRect(ctx, x, geo.barY, w, geo.barH, key === 'ip' ? 0 : 4);
        ctx.stroke();
        if (key === 'ip') {
          ctx.fillStyle = t('teal');
          ctx.fillRect(x, geo.barY, 4, geo.barH);
        }
        ctx.restore();
      }
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let font = geo.fontSize;
      for (; font >= 9; font -= 0.5) {
        ctx.font = `500 ${font}px ${FONT}`;
        if (Math.max(...lines.map(line => ctx.measureText(line).width)) <= w - 8) break;
      }
      ctx.fillStyle = t('text');
      const lineH = font * 1.15;
      const totalH = lines.length * lineH + (bytes ? geo.bytesSize + 3 : 0);
      const start = geo.barY + (geo.barH - totalH) / 2;
      lines.forEach((line, index) => ctx.fillText(line, x + w / 2, start + lineH * (index + 0.5)));
      if (bytes) {
        ctx.font = `400 ${geo.bytesSize}px ${MONO}`;
        ctx.fillStyle = t('muted');
        ctx.fillText(bytes, x + w / 2, start + lines.length * lineH + 2 + geo.bytesSize / 2);
      }
      ctx.restore();
    };
    segment(geo.ethX, geo.ethW, 'eth', geo.narrow ? ['Ethernet', 'Header'] : ['Ethernet Header'], '14 bytes');
    segment(geo.ipX, geo.ipW, 'ip', ['IPv4 Header'], '20 bytes');
    segment(geo.payloadX, geo.payloadW, 'payload', ['Payload'], '');
    ctx.save();
    ctx.strokeStyle = t('border');
    ctx.lineWidth = 1;
    roundRect(ctx, geo.barX, geo.barY, geo.barW, geo.barH, 4);
    ctx.stroke();
    ctx.restore();

    // Pointers.
    drawPointer(ctx, t, geo.ethX, {
      label: 'eth', x: geo.ethX, y: geo.row1, align: 'left', barBottom: geo.barBottom,
      alpha: 1, active: false, fontSize: geo.pointerFont, boundsWidth: W,
    });
    drawPointer(ctx, t, geo.barX + geo.barW, {
      label: 'data_end', x: geo.barX + geo.barW, y: geo.row1, align: 'right', barBottom: geo.barBottom,
      alpha: 1, active: false, fontSize: geo.pointerFont, boundsWidth: W,
    });
    drawPointer(ctx, t, geo.ipX, {
      label: 'eth + 1', x: geo.ipX, y: geo.row1, align: 'center', barBottom: geo.barBottom,
      alpha: ethPlusVisible, active: ethPlusActive, fontSize: geo.pointerFont, boundsWidth: W,
    });
    drawPointer(ctx, t, geo.ipX, {
      label: 'ip', x: geo.ipX, y: geo.row2, align: 'center', barBottom: geo.barBottom,
      alpha: ipVisible, active: ipActive, fontSize: geo.pointerFont, boundsWidth: W,
    });

    // Code expression chip.
    const codeChip = (alpha) => {
      if (alpha <= 0.01) return;
      const lines = codeText === 'ip->protocol'
        ? ['ip->protocol']
        : IPV4_CODE_LINES(geo.codeFont, W - 2 * geo.pad - 20);
      const height = lines.length * geo.codeLineH + 8;
      const width = Math.max(...lines.map(line => {
        const ctx2 = measureContext();
        ctx2.font = `400 ${geo.codeFont}px ${MONO}`;
        return ctx2.measureText(line).width;
      })) + 20;
      const x = W / 2 - width / 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      roundRect(ctx, x, geo.codeY, width, height, 4);
      ctx.fillStyle = t('surface');
      ctx.fill();
      ctx.strokeStyle = t('border');
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = t('text');
      ctx.font = `400 ${geo.codeFont}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      lines.forEach((line, index) => {
        ctx.fillText(line, x + 10, geo.codeY + 4 + geo.codeLineH * (index + 0.5));
      });
      ctx.restore();
    };
    if (codeAlpha > 0.01) codeChip(codeAlpha);

    // Expanded IPv4 header fields.
    if (panelP > 0.01) {
      const panelH = geo.panelH;
      ctx.save();
      ctx.globalAlpha = panelP;
      ctx.translate(0, (1 - panelP) * 8);
      const headerH = geo.headerH;
      const columns = geo.columns;
      const colGap = columns === 2 ? (geo.narrow ? 8 : 18) : 0;
      const panelW = geo.barW;
      const panelX = geo.barX;
      const panelY = geo.panelY;
      roundRect(ctx, panelX, panelY, panelW, panelH, 4);
      ctx.fillStyle = t('bg');
      ctx.fill();
      ctx.strokeStyle = t('border');
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = t('muted');
      ctx.font = `400 ${geo.labelSize}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('IPv4 Header · 20 bytes', panelX + 10, panelY + headerH / 2 + 1);
      const colW = (panelW - 16 - colGap * (columns - 1)) / columns;
      const rowH = geo.rowH;
      const rowTop = panelY + headerH;
      IPV4_FIELDS.forEach(([name, offset], index) => {
        const col = columns === 2 ? Math.floor(index / geo.rowsPerCol) : 0;
        const row = columns === 2 ? index % geo.rowsPerCol : index;
        const rx = panelX + 8 + col * (colW + colGap);
        const ry = rowTop + row * rowH;
        const protocol = name === 'Protocol';
        if (protocol && panelP > 0.1) {
          ctx.save();
          ctx.globalAlpha = panelP * 0.14;
          ctx.fillStyle = t('teal');
          roundRect(ctx, rx, ry + 1, colW, rowH - 2, 3);
          ctx.fill();
          ctx.restore();
          ctx.save();
          ctx.globalAlpha = panelP;
          ctx.strokeStyle = t('teal');
          ctx.lineWidth = 1.2;
          roundRect(ctx, rx, ry + 1, colW, rowH - 2, 3);
          ctx.stroke();
          ctx.fillStyle = t('teal');
          ctx.fillRect(rx, ry + 2, 3, rowH - 4);
          ctx.restore();
        }
        ctx.save();
        ctx.globalAlpha = panelP;
        ctx.fillStyle = protocol ? t('text') : t('text');
        ctx.font = `${protocol ? 600 : 400} ${geo.panelFont}px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(name, rx + 9, ry + rowH / 2 + 0.5);
        ctx.fillStyle = protocol ? t('teal') : t('muted');
        ctx.font = `400 ${geo.offsetFont}px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.fillText(offset, rx + colW - 7, ry + rowH / 2 + 0.5);
        ctx.restore();
      });
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Our packet filter.
  // ---------------------------------------------------------------------------

  const FILTER_LABELS = ['Initial state', 'Allow ICMP', 'Monitor reads', 'Block ICMP', 'Drop ICMP', 'Allow ICMP again', 'Pass again'];
  const FILTER_DESCRIPTIONS = [
    'All components start with blocked[1] = 0 and packet_count[1] = 0.',
    'An ICMP packet arrives, handle_packet increments packet_count[1], reads blocked[1], and returns XDP_PASS.',
    'monitor reads packet_count[1] and displays the updated counter.',
    './filter block icmp writes 1 to blocked[1]; filter exits.',
    'Another ICMP packet arrives, packet_count[1] increments, blocked[1] is 1, and handle_packet returns XDP_DROP.',
    './filter allow icmp writes 0 to blocked[1].',
    'Another ICMP packet arrives, packet_count[1] increments, and handle_packet returns XDP_PASS.',
  ];

  const FILTER_COUNTS = [0, 1, 1, 1, 2, 2, 3];
  const FILTER_BLOCKED = [0, 0, 0, 1, 1, 0, 0];
  const FILTER_ACTIVE = [
    [],
    ['packet', 'hook', 'handle', 'count', 'blocked'],
    ['monitor', 'count'],
    ['blocked'],
    ['packet', 'hook', 'handle', 'count', 'blocked'],
    ['filter', 'blocked'],
    ['packet', 'hook', 'handle', 'count', 'blocked'],
  ];
  const FILTER_DIM_FILTER = [false, false, false, true, true, false, true];

  function filterGeometry(W, H) {
    const narrow = W < 620;
    const pad = narrow ? (W < 380 ? 12 : 14) : 24;
    const boxH = narrow ? clamp(H * 0.085, 34, 40) : clamp(H * 0.10, 38, 48);
    const mapH = boxH + (narrow ? 6 : 8);
    const colGap = narrow ? 14 : Math.max(80, W * 0.08);
    const colW = narrow ? (W - 2 * pad - colGap) / 2 : clamp(W * 0.24, 170, 240);
    const leftCx = narrow ? pad + colW / 2 : W * 0.27;
    const rightCx = narrow ? W - pad - colW / 2 : W * 0.73;
    const centerW = narrow ? Math.min(W - 2 * pad - 46, 180) : clamp(W * 0.30, 180, 250);
    const usrY = H * 0.08;
    const boundaryY = H * 0.22;
    const mapsY = H * 0.29;
    const handleY = H * 0.47;
    const hookY = H * 0.62;
    const packetY = H * 0.77;
    const monitor = { x: leftCx - colW / 2, y: usrY, w: colW, h: boxH, label: 'monitor', subReserve: true, subSize: narrow ? 9 : 10, fontSize: narrow ? 12 : 14 };
    const filter = { x: rightCx - colW / 2, y: usrY, w: colW, h: boxH, label: 'filter', fontSize: narrow ? 12 : 14 };
    const count = { x: leftCx - colW / 2, y: mapsY, w: colW, h: mapH, label: 'packet_count', fontSize: narrow ? 11.5 : 13.5, subSize: narrow ? 9.5 : 11 };
    const blocked = { x: rightCx - colW / 2, y: mapsY, w: colW, h: mapH, label: 'blocked', fontSize: narrow ? 11.5 : 13.5, subSize: narrow ? 9.5 : 11 };
    const handle = { x: W / 2 - centerW / 2, y: handleY, w: centerW, h: boxH, label: 'handle_packet', fontSize: narrow ? 12 : 14 };
    const hook = { x: W / 2 - centerW / 2, y: hookY, w: centerW, h: boxH, label: 'XDP Hook', fontSize: narrow ? 12 : 14 };
    const packet = { x: W / 2 - centerW / 2, y: packetY, w: centerW, h: boxH, label: 'Incoming packet', fontSize: narrow ? 12 : 14 };
    const centerX = W / 2;
    const connections = {
      monitorCount: makeLine(leftCx, monitor.y + monitor.h, leftCx, count.y),
      filterBlocked: makeLine(rightCx, filter.y + filter.h, rightCx, blocked.y),
      countMonitor: makeLine(leftCx, count.y, leftCx, monitor.y + monitor.h),
      blockedFilter: makeLine(rightCx, blocked.y, rightCx, filter.y + filter.h),
      handleCount: makeLine(handle.x + handle.w * 0.25, handle.y, leftCx, count.y + count.h),
      handleBlocked: makeLine(handle.x + handle.w * 0.75, handle.y, rightCx, blocked.y + blocked.h),
      countHandle: makeLine(leftCx, count.y + count.h, handle.x + handle.w * 0.25, handle.y),
      blockedHandle: makeLine(rightCx, blocked.y + blocked.h, handle.x + handle.w * 0.75, handle.y),
      hookHandle: makeLine(centerX, hook.y, centerX, handle.y + handle.h),
      handleHook: makeLine(centerX, handle.y + handle.h, centerX, hook.y),
      packetHook: makeLine(centerX, packet.y, centerX, hook.y + hook.h),
      hookPacket: makeLine(centerX, hook.y + hook.h, centerX, packet.y),
      handlePacket: makeLine(centerX, packet.y, centerX, handle.y + handle.h),
    };
    return {
      narrow, pad, boxH, mapH, colW, centerW, usrY, boundaryY, mapsY, handleY, hookY, packetY,
      monitor, filter, count, blocked, handle, hook, packet, connections, leftCx, rightCx, centerX,
      labelSize: narrow ? 9.5 : 11, chipSize: narrow ? 10 : 11, pointerFont: narrow ? 10 : 11,
    };
  }

  function filterValue(values, fromStep, toStep, p) {
    if (p >= 0.999 || fromStep === toStep) return values[clamp(toStep, 0, values.length - 1)];
    return values[clamp(fromStep, 0, values.length - 1)];
  }

  function drawFilter(ctx, state) {
    const t = state.tokens;
    const W = state.width;
    const H = state.height;
    if (!W || !H) return;
    const geo = filterGeometry(W, H);
    const fromStep = clamp(state.previousStep, 0, FILTER_LABELS.length - 1);
    const toStep = clamp(state.step, 0, FILTER_LABELS.length - 1);
    const p = state.transitionProgress;
    const hasIn = (list, key) => list.includes(key);
    const activeOf = key => lerp(hasIn(FILTER_ACTIVE[fromStep], key) ? 1 : 0, hasIn(FILTER_ACTIVE[toStep], key) ? 1 : 0, p);
    const dimFilter = lerp(FILTER_DIM_FILTER[fromStep] ? 1 : 0, FILTER_DIM_FILTER[toStep] ? 1 : 0, p);
    const countValue = filterValue(FILTER_COUNTS, fromStep, toStep, p);
    const blockedValue = filterValue(FILTER_BLOCKED, fromStep, toStep, p);
    const monitorValue = toStep >= 2 || fromStep >= 2 ? 1 : null;
    const monitorRead = toStep >= 2 ? 'reads [1] = 1' : (fromStep >= 2 ? 'reads [1] = 1' : '');
    const monitorReadAlpha = lerp(fromStep >= 2 ? 1 : 0, toStep >= 2 ? 1 : 0, p);
    const packetStep = key => toStep === key || fromStep === key;
    const packetFrom = fromStep === 1 || fromStep === 4 || fromStep === 6;
    const packetTo = toStep === 1 || toStep === 4 || toStep === 6;
    const packetActive = lerp(packetFrom ? 1 : 0, packetTo ? 1 : 0, p);
    const monitorConnActive = lerp(fromStep === 2 ? 1 : 0, toStep === 2 ? 1 : 0, p);
    const filterConnActive = lerp((fromStep === 3 || fromStep === 5) ? 1 : 0, (toStep === 3 || toStep === 5) ? 1 : 0, p);

    // Userspace boundary and labels.
    ctx.save();
    ctx.font = `400 ${geo.labelSize}px ${MONO}`;
    ctx.fillStyle = t('muted');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Userspace', geo.pad, geo.pad + 8);
    ctx.fillText('Kernel Space', geo.pad, geo.boundaryY + 13);
    ctx.strokeStyle = t('border');
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(geo.pad, geo.boundaryY);
    ctx.lineTo(W - geo.pad, geo.boundaryY);
    ctx.stroke();
    ctx.restore();

    // Connections.
    const conn = geo.connections;
    drawConnection(ctx, t, conn.monitorCount, { baseAlpha: 0.35, overlay: 0, arrow: false });
    drawConnection(ctx, t, conn.filterBlocked, { baseAlpha: 0.35, overlay: 0, arrow: false });
    drawConnection(ctx, t, conn.countMonitor, { baseAlpha: 0.3, overlay: monitorConnActive, arrow: false });
    drawConnection(ctx, t, conn.blockedFilter, { baseAlpha: 0.3, overlay: filterConnActive, arrow: false });
    drawConnection(ctx, t, conn.handleCount, { baseAlpha: 0.4, overlay: packetActive, arrow: false });
    drawConnection(ctx, t, conn.handleBlocked, { baseAlpha: 0.4, overlay: packetActive, arrow: false });
    drawConnection(ctx, t, conn.countHandle, { baseAlpha: 0.35, overlay: packetActive, arrow: false });
    drawConnection(ctx, t, conn.blockedHandle, { baseAlpha: 0.35, overlay: packetActive, arrow: false });
    drawConnection(ctx, t, conn.hookHandle, { baseAlpha: 0.5, overlay: packetActive, arrow: false });
    drawConnection(ctx, t, conn.handleHook, { baseAlpha: 0.25, overlay: 0, arrow: false });
    drawConnection(ctx, t, conn.packetHook, { baseAlpha: 0.5, overlay: packetActive, arrow: false });
    drawConnection(ctx, t, conn.hookPacket, { baseAlpha: 0.25, overlay: 0, arrow: false });

    // Nodes.
    drawNode(ctx, t, geo.monitor, {
      active: activeOf('monitor'), fontSize: geo.monitor.fontSize,
      sub: monitorReadAlpha > 0.05 ? 'reads [1] = 1' : '', subReserve: true, subSize: geo.monitor.subSize,
    });
    drawNode(ctx, t, geo.filter, { active: activeOf('filter'), dim: dimFilter, fontSize: geo.filter.fontSize });
    drawNode(ctx, t, geo.count, {
      active: activeOf('count'), fontSize: geo.count.fontSize, sub: `[1] = ${countValue}`,
      subSize: geo.count.subSize, subColor: 'gold',
    });
    drawNode(ctx, t, geo.blocked, {
      active: activeOf('blocked'), fontSize: geo.blocked.fontSize, sub: `[1] = ${blockedValue}`,
      subSize: geo.blocked.subSize, subColor: 'gold',
    });
    drawNode(ctx, t, geo.handle, { active: activeOf('handle'), fontSize: geo.handle.fontSize });
    drawNode(ctx, t, geo.hook, { active: activeOf('hook'), fontSize: geo.hook.fontSize });
    drawNode(ctx, t, geo.packet, { active: activeOf('packet'), fontSize: geo.packet.fontSize });

    // Moving dots: only animate paths active in the destination step.
    if (state.transitionProgress < 0.999) {
      if (toStep === 2) drawConnectionDot(ctx, t, conn.countMonitor, p, { trail: true });
      if (toStep === 3 || toStep === 5) {
        drawConnectionDot(ctx, t, conn.filterBlocked, p, { trail: true });
      }
      if (toStep === 1 || toStep === 4 || toStep === 6) {
        drawConnectionDot(ctx, t, conn.handlePacket, p, { trail: true });
        drawConnectionDot(ctx, t, conn.handleCount, p, { trail: true });
        drawConnectionDot(ctx, t, conn.blockedHandle, p, { trail: true });
      }
    }

    // Filter command chip.
    const commandVisible = lerp(
      (fromStep === 3 || fromStep === 5) ? 1 : 0,
      (toStep === 3 || toStep === 5) ? 1 : 0,
      p
    );
    let commandText = '';
    if (toStep === 3) commandText = './filter block icmp';
    else if (toStep === 5) commandText = './filter allow icmp';
    else if (fromStep === 3) commandText = './filter block icmp';
    else if (fromStep === 5) commandText = './filter allow icmp';
    if (commandVisible > 0.05) {
      drawChip(ctx, t, commandText, geo.rightCx, (geo.boundaryY + geo.mapsY) / 2, {
        align: 'center',
        alpha: commandVisible,
        active: true,
        fontSize: geo.chipSize,
        boundsWidth: W,
        padX: 5,
        padY: 3,
      });
    }

    // Packet result chip.
    let status = null;
    if (toStep === 1 || toStep === 6) status = { text: 'XDP_PASS', color: 'success' };
    else if (toStep === 4) status = { text: 'XDP_DROP', color: 'error' };
    else if (fromStep === 1 || fromStep === 6) status = { text: 'XDP_PASS', color: 'success' };
    else if (fromStep === 4) status = { text: 'XDP_DROP', color: 'error' };
    const statusAlpha = lerp(
      (fromStep === 1 || fromStep === 4 || fromStep === 6) ? 1 : 0,
      (toStep === 1 || toStep === 4 || toStep === 6) ? 1 : 0,
      p
    );
    if (status && statusAlpha > 0.05) {
      const y = geo.handle.y - (geo.narrow ? 12 : 15);
      ctx.save();
      ctx.globalAlpha = statusAlpha;
      const text = status.text;
      ctx.font = `400 ${geo.chipSize}px ${MONO}`;
      const width = ctx.measureText(text).width + 16;
      const height = geo.chipSize + 10;
      const x = geo.centerX - width / 2;
      const top = y - height / 2;
      roundRect(ctx, x, top, width, height, 3);
      ctx.fillStyle = t('surface');
      ctx.fill();
      ctx.strokeStyle = t(status.color);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = t(status.color);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, geo.centerX, y + 0.5);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Initialization.
  // ---------------------------------------------------------------------------

  staticDiagram('xdp-placement', {
    aspectFor: () => 1,
    draw: drawXdpPlacement,
    labels: ['Where XDP sits'],
  });

  steppedDiagram('ebpf-overview', {
    steps: OVERVIEW_STATES.length,
    labels: OVERVIEW_LABELS,
    descriptions: OVERVIEW_DESCRIPTIONS,
    aspectFor: width => width < 380 ? 0.8 : (width < 620 ? 1 : 2.4),
    draw: drawOverview,
    duration: 260,
  });

  steppedDiagram('packet-data', {
    steps: 4,
    labels: PACKET_LABELS,
    descriptions: PACKET_DESCRIPTIONS,
    aspectFor: () => 1,
    draw: drawPacketData,
  });

  steppedDiagram('ipv4-header', {
    steps: 4,
    labels: IPV4_LABELS,
    descriptions: IPV4_DESCRIPTIONS,
    aspectFor: () => 1,
    draw: drawIpv4,
  });

  steppedDiagram('packet-filter', {
    steps: 7,
    labels: FILTER_LABELS,
    descriptions: FILTER_DESCRIPTIONS,
    aspectFor: width => width < 380 ? 0.8 : (width < 620 ? 1 : 16 / 9),
    draw: drawFilter,
    duration: 600,
  });
})();
