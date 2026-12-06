/**
 * DOCX Document Generator for Tamil Unicode Text
 * Built with docx npm package to produce genuine, beautifully formatted Word files (.docx)
 * with Complex-Script (w:cs) TAU-Marutham font styles, bordered tables, and proper orientation.
 */
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  Footer,
  PageNumber,
  HeadingLevel,
  ShadingType,
  PageOrientation,
  VerticalAlign
} from 'docx';
import { OCRProcessResult, DocxExportConfig, TableBlock } from '../types';
import { buildDocumentBlocks, columnWeights } from './documentBlocks';
import { toLetterPages, usableLayout } from './layoutModel';
import { generateLayoutDocxBlob } from './layoutDocx';

function makeFontSpec(fontName: string) {
  return {
    name: fontName,
    ascii: fontName,
    hAnsi: fontName,
    cs: fontName,
    eastAsia: fontName
  };
}

function makeBorders(borderColor: string) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: borderColor };
  return {
    top: border,
    bottom: border,
    left: border,
    right: border
  };
}

const CELL_MARGINS = {
  top: 90,
  bottom: 90,
  left: 130,
  right: 130
};

/**
 * Parses lightweight inline **bold** markers so Gemini-formatted headings/labels
 * render cleanly in Word instead of leaking literal asterisks.
 */
function buildStyledRuns(
  text: string,
  primaryFont: string,
  sizeHalfPoints: number,
  color: string,
  forceBold = false,
  underline = false
): TextRun[] {
  const fontSpec = makeFontSpec(primaryFont);
  if (!text.includes('**')) {
    return [
      new TextRun({
        text: text || ' ',
        bold: forceBold,
        underline: underline ? {} : undefined,
        size: sizeHalfPoints,
        font: fontSpec,
        color
      })
    ];
  }

  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part) => {
    const isStrong = part.startsWith('**') && part.endsWith('**') && part.length > 4;
    const cleanText = isStrong ? part.slice(2, -2) : part;
    return new TextRun({
      text: cleanText,
      bold: forceBold || isStrong,
      underline: underline ? {} : undefined,
      size: sizeHalfPoints,
      font: fontSpec,
      color
    });
  });
}

function renderTableBlock(
  tbl: TableBlock,
  primaryFont: string,
  halfPoints: number,
  borderColor: string,
  usableWidthTwips = 9506
): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const fontSpec = makeFontSpec(primaryFont);
  const cellBorders = makeBorders(borderColor);

  if (tbl.caption && !/^Page\s+\d+\s+Table\s+\d+$/i.test(tbl.caption.trim())) {
    out.push(
      new Paragraph({
        spacing: { before: 140, after: 60 },
        children: [
          new TextRun({
            text: tbl.caption,
            bold: true,
            size: halfPoints,
            font: fontSpec,
            color: '0F172A'
          })
        ]
      })
    );
  }

  const maxRowCols = tbl.rows.reduce((max, r) => Math.max(max, r.length), 0);
  const colCount = Math.max(1, tbl.headers?.length || 0, maxRowCols);
  // Column widths follow content (as in the preview), not equal splits.
  const colTwips = columnWeights(tbl, colCount).map((w) => Math.round(w * usableWidthTwips));
  const cellWidth = (idx: number) => ({ size: colTwips[idx], type: WidthType.DXA });

  const tableRows: TableRow[] = [];

  if (tbl.headers && tbl.headers.length > 0) {
    tableRows.push(
      new TableRow({
        tableHeader: true,
        children: Array.from({ length: colCount }, (_, idx) => tbl.headers[idx] ?? '').map(
          (h, idx) =>
            new TableCell({
              width: cellWidth(idx),
              margins: CELL_MARGINS,
              borders: cellBorders,
              verticalAlign: VerticalAlign.CENTER,
              shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: buildStyledRuns(h || ' ', primaryFont, halfPoints, '0F172A', true)
                })
              ]
            })
        )
      })
    );
  }

  for (const row of tbl.rows) {
    const paddedRow = Array.from({ length: colCount }, (_, idx) => row[idx] ?? '');
    tableRows.push(
      new TableRow({
        children: paddedRow.map(
          (cell, idx) =>
            new TableCell({
              width: cellWidth(idx),
              margins: CELL_MARGINS,
              borders: cellBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  children: buildStyledRuns(cell || ' ', primaryFont, halfPoints, '1E293B')
                })
              ]
            })
        )
      })
    );
  }

  if (tableRows.length > 0) {
    out.push(
      new Table({
        width: { size: usableWidthTwips, type: WidthType.DXA },
        columnWidths: colTwips,
        rows: tableRows
      })
    );
    out.push(new Paragraph({ spacing: { before: 100, after: 60 }, children: [] }));
  }

  return out;
}

export async function generateTamilDocxBlob(
  result: OCRProcessResult,
  config: DocxExportConfig
): Promise<Blob> {
  const primaryFont = config.fontFamily || 'TAU-Marutham';

  // Digital PDF, text unedited: rebuild the PDF's own page layout.
  const layout = usableLayout(result);
  if (layout) {
    // The PDF's own line breaks are kept (Word still justifies lines that end in a manual
    // break), so every line holds the same words as in the PDF whatever the font's width.
    return generateLayoutDocxBlob(toLetterPages(layout), {
      font: primaryFont,
      title: result.metadata?.documentTitle,
      keepLineBreaks: true,
    });
  }
  const fontSpec = makeFontSpec(primaryFont);
  const defaultFontSizePt = config.fontSize || 12;
  const halfPoints = defaultFontSizePt * 2;
  const borderColor = (config.tableBorderColor || 'CBD5E0').replace('#', '');

  const docChildren: (Paragraph | Table)[] = [];
  // A4 minus the 1200-twip margins set below.
  const usableWidthTwips = (config.pageOrientation === 'landscape' ? 16838 : 11906) - 2400;

  // 1. Government / Official Letterhead (if configured)
  if (config.includeHeaderLetterhead) {
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 60 },
        children: [
          new TextRun({
            text: config.letterheadText || 'தமிழ்நாடு அரசு / GOVERNMENT OF TAMIL NADU',
            bold: true,
            size: halfPoints + 6,
            font: fontSpec,
            color: '1A365D'
          })
        ]
      })
    );

    if (config.subLetterheadText) {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 180 },
          children: [
            new TextRun({
              text: config.subLetterheadText,
              size: halfPoints,
              font: fontSpec,
              color: '4A5568'
            })
          ]
        })
      );
    }
  }

  // 2. Document Title
  const firstLineText = result.lines[0]?.tamilText?.trim();
  const isFirstLineTitle =
    firstLineText &&
    (firstLineText === config.documentTitle ||
      firstLineText === result.metadata?.documentTitle ||
      result.lines[0]?.type === 'HEADER');

  if (
    config.documentTitle &&
    !isFirstLineTitle &&
    config.documentTitle !== 'தமிழ் ஆவணம்' &&
    config.documentTitle !== 'Tamil Document'
  ) {
    docChildren.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { before: 180, after: 180 },
        children: [
          new TextRun({
            text: config.documentTitle,
            bold: true,
            size: halfPoints + 4,
            font: fontSpec,
            color: '1A202C'
          })
        ]
      })
    );
  }

  // 3. Metadata Box Table
  if (
    config.includeDocumentMetadata &&
    (result.metadata?.orderNumber || result.metadata?.department || result.metadata?.subject)
  ) {
    const metaRows: TableRow[] = [];

    if (result.metadata.department) {
      metaRows.push(createMetaRow('துறை / Department', result.metadata.department, primaryFont, halfPoints, borderColor));
    }
    if (result.metadata.orderNumber) {
      metaRows.push(createMetaRow('அரசாணை எண் / Order No', result.metadata.orderNumber, primaryFont, halfPoints, borderColor));
    }
    if (result.metadata.dateStr) {
      metaRows.push(createMetaRow('நாள் / Date', result.metadata.dateStr, primaryFont, halfPoints, borderColor));
    }
    if (result.metadata.subject) {
      metaRows.push(createMetaRow('பொருள் / Subject', result.metadata.subject, primaryFont, halfPoints, borderColor));
    }
    if (result.metadata.reference) {
      metaRows.push(createMetaRow('பார்வை / Reference', result.metadata.reference, primaryFont, halfPoints, borderColor));
    }

    if (metaRows.length > 0) {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: metaRows
        })
      );
      docChildren.push(new Paragraph({ spacing: { before: 180, after: 120 }, children: [] }));
    }
  }

  // 4. Document body: lines and inline tables in preview order (shared with Excel export)
  for (const block of buildDocumentBlocks(result)) {
    if (block.kind === 'table') {
      docChildren.push(...renderTableBlock(block.table, primaryFont, halfPoints, borderColor, usableWidthTwips));
      continue;
    }
    const { line, role, underline } = block;
    if (role === 'title' || role === 'header') {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 120 },
          children: buildStyledRuns(
            line.tamilText,
            primaryFont,
            role === 'title' ? halfPoints + 4 : halfPoints + 1,
            '0F172A',
            true
          )
        })
      );
    } else if (role === 'signature') {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 240, after: 80 },
          children: buildStyledRuns(line.tamilText, primaryFont, halfPoints, '1E293B', true)
        })
      );
    } else if (role === 'label') {
      docChildren.push(
        new Paragraph({
          spacing: { before: 100, after: 80 },
          children: buildStyledRuns(line.tamilText, primaryFont, halfPoints, '1E293B', true)
        })
      );
    } else {
      docChildren.push(
        new Paragraph({
          spacing: {
            before: 80,
            after: 80,
            line: Math.round((config.lineSpacing || 1.15) * 240)
          },
          children: buildStyledRuns(line.tamilText, primaryFont, halfPoints, '1E293B', underline, underline)
        })
      );
    }
  }

  // 6. Optional Pronunciation / Transliteration & Gloss Appendix
  if (config.includePronunciationAppendix) {
    docChildren.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 300, after: 120 },
        children: [
          new TextRun({
            text: 'இணைப்பு: உச்சரிப்பு மற்றும் அரசு சொல் விளக்கம் (ISO 15919 Appendix & Glossary)',
            bold: true,
            size: halfPoints + 2,
            font: fontSpec,
            color: '2B6CB0'
          })
        ]
      })
    );

    const cellBorders = makeBorders(borderColor);
    const glossRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          createHeaderCell('தமிழ் சொல் / Tamil Term', primaryFont, halfPoints, cellBorders),
          createHeaderCell('ISO 15919 Transliteration', primaryFont, halfPoints, cellBorders),
          createHeaderCell('பொருள் / Official English Meaning', primaryFont, halfPoints, cellBorders)
        ]
      })
    ];

    const uniqueWords = new Map<string, { iso: string; meaning: string }>();
    for (const line of result.lines) {
      for (const w of line.words) {
        if (w.isGovernmentTerm && w.meaningEn && !uniqueWords.has(w.text)) {
          uniqueWords.set(w.text, { iso: w.isoTransliteration, meaning: w.meaningEn });
        }
      }
    }

    for (const [term, data] of uniqueWords.entries()) {
      glossRows.push(
        new TableRow({
          children: [
            createBodyCell(term, primaryFont, halfPoints, true, cellBorders),
            createBodyCell(data.iso, 'Courier New', halfPoints - 2, false, cellBorders),
            createBodyCell(data.meaning, primaryFont, halfPoints - 2, false, cellBorders)
          ]
        })
      );
    }

    if (uniqueWords.size > 0) {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: glossRows
        })
      );
    }
  }

  const isLandscape = config.pageOrientation === 'landscape';

  // Create the final Document with styles defaults for TAU-Marutham
  const doc = new Document({
    title: config.documentTitle || 'Tamil Unicode Document',
    description: 'Converted from legacy Tamil document using Tamify OCR & Unicode DOCX engine.',
    styles: {
      default: {
        document: {
          run: {
            font: fontSpec,
            size: halfPoints,
            color: '1E293B'
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
            },
            margin: {
              top: 1200,
              bottom: 1200,
              left: 1200,
              right: 1200
            }
          }
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'பக்கம் ',
                    size: 18,
                    font: fontSpec,
                    color: '718096'
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 18,
                    font: fontSpec,
                    color: '718096'
                  }),
                  new TextRun({
                    text: ' / ',
                    size: 18,
                    font: fontSpec,
                    color: '718096'
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 18,
                    font: fontSpec,
                    color: '718096'
                  })
                ]
              })
            ]
          })
        },
        children: docChildren
      }
    ]
  });

  return await Packer.toBlob(doc);
}

function createMetaRow(
  label: string,
  value: string,
  font: string,
  halfPoints: number,
  borderColor: string
): TableRow {
  const fontSpec = makeFontSpec(font);
  const borders = makeBorders(borderColor);
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 30, type: WidthType.PERCENTAGE },
        margins: CELL_MARGINS,
        shading: { type: ShadingType.CLEAR, fill: 'F7FAFC' },
        borders,
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: label,
                bold: true,
                size: halfPoints - 2,
                font: fontSpec,
                color: '4A5568'
              })
            ]
          })
        ]
      }),
      new TableCell({
        width: { size: 70, type: WidthType.PERCENTAGE },
        margins: CELL_MARGINS,
        borders,
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: value,
                size: halfPoints - 2,
                font: fontSpec,
                color: '1A202C'
              })
            ]
          })
        ]
      })
    ]
  });
}

function createHeaderCell(
  text: string,
  font: string,
  halfPoints: number,
  borders: ReturnType<typeof makeBorders>
): TableCell {
  return new TableCell({
    margins: CELL_MARGINS,
    borders,
    shading: { type: ShadingType.CLEAR, fill: 'EDF2F7' },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text,
            bold: true,
            size: halfPoints - 2,
            font: makeFontSpec(font),
            color: '2D3748'
          })
        ]
      })
    ]
  });
}

function createBodyCell(
  text: string,
  font: string,
  halfPoints: number,
  bold: boolean,
  borders: ReturnType<typeof makeBorders>
): TableCell {
  return new TableCell({
    margins: CELL_MARGINS,
    borders,
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold,
            size: halfPoints,
            font: makeFontSpec(font),
            color: '2D3748'
          })
        ]
      })
    ]
  });
}
