window.MindNookPdf = (function () {
  const PLAIN = /^[\u0000-\u00FF\u2013\u2014\u2018\u2019\u201A\u201C\u201D\u201E\u2022\u2026\u20AC]*$/;
  const RTL = /^[^A-Za-z\u00C0-\u024F\u0900-\u0D7F]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
  const FAMILY = '"Noto Sans", "Noto Sans Devanagari", "Noto Sans Telugu", "Noto Sans Arabic", system-ui, sans-serif';
  const SCALE = 3;
  const LINES_PER_BLOCK = 30;

  function needsImage(value) {
    return typeof value === 'string' && !PLAIN.test(value);
  }

  function graphemes(text) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      return Array.from(new Intl.Segmenter().segment(text), part => part.segment);
    }
    return Array.from(text);
  }

  function wrap(context, text, width) {
    const lines = [];
    String(text).split(/\r?\n/).forEach(paragraph => {
      let line = '';
      paragraph.split(/(\s+)/).forEach(token => {
        if (context.measureText(line + token).width <= width) {
          line += token;
          return;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = '';
        if (!token.trim()) return;
        if (context.measureText(token).width <= width) {
          line = token;
          return;
        }
        graphemes(token).forEach(char => {
          if (line && context.measureText(line + char).width > width) {
            lines.push(line);
            line = '';
          }
          line += char;
        });
      });
      lines.push(line.trimEnd());
    });
    return lines;
  }

  function createCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function toImages(text, width, fontSize) {
    const font = `${fontSize * SCALE}px ${FAMILY}`;
    const measure = createCanvas(1, 1).getContext('2d');
    measure.font = font;
    const lines = wrap(measure, text, width * SCALE);
    const lineHeight = fontSize * 1.6;
    const rightToLeft = RTL.test(text);
    const images = [];
    for (let start = 0; start < lines.length; start += LINES_PER_BLOCK) {
      const block = lines.slice(start, start + LINES_PER_BLOCK);
      const height = block.length * lineHeight;
      const canvas = createCanvas(Math.ceil(width * SCALE), Math.ceil(height * SCALE));
      const context = canvas.getContext('2d');
      context.font = font;
      context.fillStyle = '#323735';
      context.textBaseline = 'middle';
      context.direction = rightToLeft ? 'rtl' : 'ltr';
      context.textAlign = rightToLeft ? 'right' : 'left';
      block.forEach((line, index) => {
        context.fillText(line, rightToLeft ? canvas.width : 0, (index + 0.5) * lineHeight * SCALE);
      });
      images.push({ data: canvas.toDataURL('image/png'), width, height });
    }
    return images;
  }

  function table(doc, options) {
    const margin = options.margin?.left ?? 40;
    const columns = options.head?.[0]?.length || options.body?.[0]?.length || 1;
    const share = (doc.internal.pageSize.getWidth() - margin * 2) / columns;
    const fontSize = options.styles?.fontSize || options.bodyStyles?.fontSize || 9;
    const body = [];
    (options.body || []).forEach(row => {
      const parts = row.map((value, column) => {
        if (!needsImage(value)) return [value];
        const width = (options.columnStyles?.[column]?.cellWidth || share) - 10;
        return toImages(value, width, fontSize).map(image => ({
          content: '',
          image,
          styles: { minCellHeight: image.height + 8, minCellWidth: image.width + 10 },
        }));
      });
      const count = Math.max(...parts.map(part => part.length));
      for (let i = 0; i < count; i++) body.push(parts.map(part => part[i] ?? ''));
    });
    doc.autoTable({
      ...options,
      body,
      rowPageBreak: 'avoid',
      didDrawCell: data => {
        const image = data.section === 'body' && data.cell.raw?.image;
        if (!image) return;
        const scale = Math.min(1, (data.cell.width - 6) / image.width);
        doc.addImage(image.data, 'PNG', data.cell.x + 4, data.cell.y + 4, image.width * scale, image.height * scale, undefined, 'FAST');
      },
    });
  }

  return { table, needsImage, wrap };
})();
if (typeof module !== 'undefined' && module.exports) { module.exports = window.MindNookPdf; }
