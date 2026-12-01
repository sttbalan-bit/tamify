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
  Header,
  Footer,
  PageNumber,
  HeadingLevel,
  ShadingType,
  PageOrientation,
  VerticalAlign
} from 'docx';
import { OCRProcessResult, DocxExportConfig, TableBlock } from '../types';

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
  borderColor: string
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
  const colWidthPct = Math.max(10, Math.floor(100 / colCount));

  const tableRows: TableRow[] = [];

  if (tbl.headers && tbl.headers.length > 0) {
    tableRows.push(
      new TableRow({
        tableHeader: true,
        children: tbl.headers.map(
          (h) =>
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              margins: CELL_MARGINS,
              borders: cellBorders,
              verticalAlign: VerticalAlign.CENTER,
              shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: buildStyledRuns(h, primaryFont, halfPoints, '0F172A', true)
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
          (cell) =>
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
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
        width: { size: 100, type: WidthType.PERCENTAGE },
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
  const fontSpec = makeFontSpec(primaryFont);
  const defaultFontSizePt = config.fontSize || 12;
  const halfPoints = defaultFontSizePt * 2;
  const borderColor = (config.tableBorderColor || 'CBD5E0').replace('#', '');

  const docChildren: (Paragraph | Table)[] = [];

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

  // 4. Document Body Lines & Inline Multi-Table Placement
  let nextTableIndex = 0;
  let hadInlineTables = false;
  let i = 0;
  while (i < result.lines.length) {
    const line = result.lines[i];
    const textTrim = line.tamilText.trim();

    if (/^Page\s+\d+\s+Table\s+\d+$/i.test(textTrim) || /^\*{4,}$/.test(textTrim)) {
      i++;
      continue;
    }

    if (line.type === 'TABLE_ROW' || textTrim.includes('|')) {
      hadInlineTables = true;
      // Collect contiguous block of pipe/table lines, splitting cleanly on repeated header rows
      const subBlocks: string[][] = [[]];
      while (
        i < result.lines.length &&
        (result.lines[i].type === 'TABLE_ROW' || result.lines[i].tamilText.trim().includes('|'))
      ) {
        const rowStr = result.lines[i].tamilText.trim();
        const curBlock = subBlocks[subBlocks.length - 1];
        const looksLikeRestartedHeader =
          curBlock.length >= 2 &&
          /(?:வ\.?\s*எண்|வரிசை\s*எண்|sl\.?\s*no|s\.?\s*no)/i.test(rowStr.split('|')[0] || rowStr);
        if (looksLikeRestartedHeader) {
          subBlocks.push([rowStr]);
        } else {
          curBlock.push(rowStr);
        }
        i++;
      }

      for (const rawBlock of subBlocks) {
        if (result.tables && nextTableIndex < result.tables.length) {
          const tbl = result.tables[nextTableIndex++];
          const prevLineText = i > 0 ? result.lines[subBlocks.length === 1 ? Math.max(0, i - rawBlock.length - 1) : i]?.tamilText?.trim() : '';
          const suppressCaption = Boolean(tbl.caption && prevLineText && prevLineText.includes(tbl.caption.trim()));
          docChildren.push(
            ...renderTableBlock(
              suppressCaption ? { ...tbl, caption: undefined } : tbl,
              primaryFont,
              halfPoints,
              borderColor
            )
          );
        } else {
          const parsedRows = rawBlock
            .map((row) =>
              row
                .split('|')
                .map((c) => c.trim())
                .filter((c) => c !== '' && !/^-+$/.test(c))
            )
            .filter((r) => r.length >= 2);
          if (parsedRows.length > 0) {
            const inlineTable: TableBlock = {
              id: `inline-tbl-${nextTableIndex++}`,
              headers: parsedRows[0],
              rows: parsedRows.slice(1)
            };
            docChildren.push(...renderTableBlock(inlineTable, primaryFont, halfPoints, borderColor));
          }
        }
      }
      continue;
    }

    const isCenteredHeader =
      line.type === 'HEADER' ||
      textTrim === '(அல்லது)' ||
      textTrim === 'அல்லது' ||
      textTrim.startsWith('உறுதிமொழி படிவம்');

    const isUnderlined =
      textTrim.includes('தேர்வு செய்யப்பட்டிருக்க வேண்டும்') ||
      textTrim.includes('கீழ்க்காணும்');

    if (isCenteredHeader) {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 120 },
          children: buildStyledRuns(
            line.tamilText,
            primaryFont,
            i === 0 ? halfPoints + 4 : halfPoints + 1,
            '0F172A',
            true
          )
        })
      );
    } else if (line.type === 'SIGNATURE') {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 240, after: 80 },
          children: buildStyledRuns(line.tamilText, primaryFont, halfPoints, '1E293B', true)
        })
      );
    } else if (line.type === 'REFERENCE' || line.type === 'SUBJECT') {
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
          children: buildStyledRuns(
            line.tamilText,
            primaryFont,
            halfPoints,
            '1E293B',
            isUnderlined,
            isUnderlined
          )
        })
      );
    }

    i++;
  }

  // 5. Render Any Remaining Structured Tables Not Encountered Inline
  if (result.tables && !hadInlineTables && nextTableIndex < result.tables.length) {
    for (let t = nextTableIndex; t < result.tables.length; t++) {
      docChildren.push(...renderTableBlock(result.tables[t], primaryFont, halfPoints, borderColor));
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
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${primaryFont} • Tamil Unicode Export (UTF-8)`,
                    size: 16,
                    color: '718096',
                    font: fontSpec
                  })
                ]
              })
            ]
          })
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
