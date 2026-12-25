const PDFDocument = require('pdfkit');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
  BorderStyle,
} = require('docx');

const ACCENT_HEX = {
  default: '4F46E5',
  indigo: '4F46E5',
  emerald: '059669',
  amber: 'D97706',
  rose: 'E11D48',
  sky: '0284C7',
  violet: '7C3AED',
};

function sanitizeFilename(title, extension) {
  const slug = String(title || 'note')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'note'}.${extension}`;
}

function buildMarkdown(note, images) {
  const lines = [`# ${note.title}`];

  if (note.tags && note.tags.length > 0) {
    lines.push('', `Tags: ${note.tags.map((tag) => `#${tag}`).join(' ')}`);
  }

  lines.push(`Updated: ${new Date(note.updated_at).toISOString()}`);

  if (note.summary) {
    lines.push('', `> **Summary:** ${note.summary}`);
  }

  if (note.content) {
    lines.push('', note.content);
  }

  if (note.checklist && note.checklist.length > 0) {
    lines.push('', '## Checklist');
    for (const item of note.checklist) {
      lines.push(`- [${item.is_checked ? 'x' : ' '}] ${item.text}`);
    }
  }

  if (images.length > 0) {
    lines.push('', '## Attached Images');
    for (const img of images) {
      lines.push(`- ${img.filename} (${img.mime_type}, ${Math.round(img.size_bytes / 1024)} KB)`);
    }
  }

  return lines.join('\n') + '\n';
}

function buildPlainText(note, images) {
  const lines = [note.title, '='.repeat(Math.min(note.title.length, 60))];

  if (note.tags && note.tags.length > 0) {
    lines.push(`Tags: ${note.tags.join(', ')}`);
  }

  lines.push(`Updated: ${new Date(note.updated_at).toISOString()}`);

  if (note.summary) {
    lines.push('', `SUMMARY: ${note.summary}`);
  }

  if (note.content) {
    lines.push('', note.content);
  }

  if (note.checklist && note.checklist.length > 0) {
    lines.push('', 'CHECKLIST:');
    for (const item of note.checklist) {
      lines.push(`${item.is_checked ? '[x]' : '[ ]'} ${item.text}`);
    }
  }

  if (images.length > 0) {
    lines.push('', 'ATTACHED IMAGES:');
    for (const img of images) {
      lines.push(`- ${img.filename} (${img.mime_type})`);
    }
  }

  return lines.join('\n') + '\n';
}

function buildPdfBuffer(note, images) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    const accent = `#${ACCENT_HEX[note.color] || ACCENT_HEX.default}`;

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Accent bar across the top edge of the first page
    doc.rect(0, 0, doc.page.width, 8).fill(accent);

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(22).text(note.title, { lineGap: 4 });

    const metaParts = [`Updated ${new Date(note.updated_at).toLocaleString('en-US')}`];
    if (note.is_pinned) {
      metaParts.unshift('Pinned');
    }
    if (note.tags && note.tags.length > 0) {
      metaParts.push(`Tags: ${note.tags.map((t) => `#${t}`).join('  ')}`);
    }

    doc.moveDown(0.3).fillColor('#64748B').font('Helvetica').fontSize(10).text(metaParts.join('  •  '));
    doc.moveDown(0.8);

    if (note.summary) {
      const boxTop = doc.y;
      const boxWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      const textHeight = doc.heightOfString(note.summary, { width: boxWidth - 24 });
      const boxHeight = textHeight + 34;

      doc.roundedRect(doc.page.margins.left, boxTop, boxWidth, boxHeight, 6).fill('#EEF2FF');
      doc.fillColor(accent).font('Helvetica-Bold').fontSize(9).text('SUMMARY', doc.page.margins.left + 12, boxTop + 10);
      doc.fillColor('#1E293B').font('Helvetica').fontSize(11).text(note.summary, doc.page.margins.left + 12, boxTop + 24, { width: boxWidth - 24 });
      doc.y = boxTop + boxHeight + 16;
    }

    if (note.content) {
      doc.fillColor('#1E293B').font('Helvetica').fontSize(11.5).text(note.content, { lineGap: 4 });
      doc.moveDown(1);
    }

    if (note.checklist && note.checklist.length > 0) {
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(13).text('Checklist');
      doc.moveDown(0.4);

      for (const item of note.checklist) {
        if (doc.y > doc.page.height - 80) {
          doc.addPage();
        }
        const x = doc.page.margins.left;
        const y = doc.y + 2;

        // Draw vector checkboxes because Helvetica lacks crisp checkbox Unicode glyphs
        doc.rect(x, y, 10, 10).strokeColor(item.is_checked ? accent : '#94A3B8').lineWidth(1.2).stroke();
        if (item.is_checked) {
          doc.rect(x, y, 10, 10).fill(accent);
          doc.moveTo(x + 2, y + 5).lineTo(x + 4.3, y + 7.5).lineTo(x + 8, y + 2.5).strokeColor('#FFFFFF').lineWidth(1.4).stroke();
        }

        doc
          .fillColor(item.is_checked ? '#64748B' : '#1E293B')
          .font('Helvetica')
          .fontSize(11)
          .text(item.text, x + 18, doc.y, {
            strike: item.is_checked,
            width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 18,
          });
        doc.moveDown(0.35);
      }
      doc.moveDown(0.8);
    }

    if (images.length > 0) {
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(13).text('Images');
      doc.moveDown(0.5);

      const maxWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      for (const img of images) {
        if (doc.y > doc.page.height - 200) {
          doc.addPage();
        }
        // PDFKit natively embeds PNG and JPEG buffers
        if (img.mime_type === 'image/png' || img.mime_type === 'image/jpeg') {
          try {
            doc.image(img.data, { fit: [maxWidth, 260] });
            doc.moveDown(0.25);
            doc.fillColor('#64748B').font('Helvetica').fontSize(9).text(img.filename);
            doc.moveDown(0.8);
            continue;
          } catch {
            // Fall through to caption if image buffer cannot be decoded
          }
        }
        doc.fillColor('#64748B').font('Helvetica-Oblique').fontSize(10).text(`[Attached image: ${img.filename} (${img.mime_type})]`);
        doc.moveDown(0.4);
      }
    }

    doc.end();
  });
}

function docxImageType(mimeType) {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/gif') return 'gif';
  return null;
}

async function buildDocxBuffer(note, images) {
  const accent = ACCENT_HEX[note.color] || ACCENT_HEX.default;
  const children = [
    new Paragraph({
      text: note.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
  ];

  const metaParts = [`Updated ${new Date(note.updated_at).toLocaleString('en-US')}`];
  if (note.is_pinned) metaParts.unshift('Pinned');
  if (note.tags && note.tags.length > 0) {
    metaParts.push(`Tags: ${note.tags.map((t) => `#${t}`).join(' ')}`);
  }

  children.push(
    new Paragraph({
      children: [new TextRun({ text: metaParts.join('  •  '), color: '64748B', size: 20 })],
      spacing: { after: 240 },
    }),
  );

  if (note.summary) {
    children.push(
      new Paragraph({
        border: { left: { style: BorderStyle.SINGLE, size: 18, space: 10, color: accent } },
        children: [
          new TextRun({ text: 'Summary: ', bold: true, color: accent, size: 22 }),
          new TextRun({ text: note.summary, size: 22, color: '1E293B' }),
        ],
        spacing: { before: 120, after: 240 },
      }),
    );
  }

  if (note.content) {
    for (const line of note.content.split(/\r?\n/)) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: line || ' ', size: 22 })],
          spacing: { after: 100 },
        }),
      );
    }
  }

  if (note.checklist && note.checklist.length > 0) {
    children.push(
      new Paragraph({
        text: 'Checklist',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 120 },
      }),
    );

    for (const item of note.checklist) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${item.is_checked ? '[x]' : '[ ]'} `,
              bold: true,
              color: item.is_checked ? accent : '64748B',
              size: 22,
            }),
            new TextRun({
              text: item.text,
              strike: item.is_checked,
              color: item.is_checked ? '64748B' : '0F172A',
              size: 22,
            }),
          ],
          spacing: { after: 80 },
        }),
      );
    }
  }

  if (images.length > 0) {
    children.push(
      new Paragraph({
        text: 'Images',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 120 },
      }),
    );

    for (const img of images) {
      const type = docxImageType(img.mime_type);
      if (type) {
        try {
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: img.data,
                  transformation: { width: 460, height: 280 },
                  type,
                }),
              ],
              spacing: { after: 80 },
            }),
          );
          children.push(
            new Paragraph({
              children: [new TextRun({ text: img.filename, italics: true, color: '64748B', size: 18 })],
              spacing: { after: 160 },
            }),
          );
          continue;
        } catch {
          // Fall through to caption if image cannot be embedded
        }
      }

      children.push(
        new Paragraph({
          children: [new TextRun({ text: `[Attached image: ${img.filename} (${img.mime_type})]`, italics: true, color: '64748B' })],
          spacing: { after: 100 },
        }),
      );
    }
  }

  const document = new Document({
    sections: [{ children }],
  });

  return Packer.toBuffer(document);
}

async function exportNote(note, images, format) {
  if (format === 'pdf') {
    return {
      buffer: await buildPdfBuffer(note, images),
      contentType: 'application/pdf',
      filename: sanitizeFilename(note.title, 'pdf'),
    };
  }

  if (format === 'docx') {
    return {
      buffer: await buildDocxBuffer(note, images),
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      filename: sanitizeFilename(note.title, 'docx'),
    };
  }

  if (format === 'md') {
    return {
      buffer: Buffer.from(buildMarkdown(note, images), 'utf8'),
      contentType: 'text/markdown; charset=utf-8',
      filename: sanitizeFilename(note.title, 'md'),
    };
  }

  return {
    buffer: Buffer.from(buildPlainText(note, images), 'utf8'),
    contentType: 'text/plain; charset=utf-8',
    filename: sanitizeFilename(note.title, 'txt'),
  };
}

module.exports = {
  exportNote,
};
