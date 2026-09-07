/**
 * DOCX Document Generator for Tamil Unicode Text
 * Built with docx npm package to produce genuine, beautifully formatted Word files (.docx)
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
  ShadingType
} from 'docx';
import { OCRProcessResult, DocxExportConfig } from '../types';

export async function generateTamilDocxBlob(
  result: OCRProcessResult,
  config: DocxExportConfig
): Promise<Blob> {
  const primaryFont = config.fontFamily || 'TAU-Marutham';
  const defaultFontSizePt = config.fontSize || 12;
  const halfPoints = defaultFontSizePt * 2; // docx uses half-points (12pt = 24)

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
            font: primaryFont,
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
              font: primaryFont,
              color: '4A5568'
            })
          ]
        })
      );
    }
  }

  // 2. Document Title (Only add if not already the first heading line of the document)
  const firstLineText = result.lines[0]?.tamilText?.trim();
  const isFirstLineTitle = firstLineText && (
    firstLineText === config.documentTitle ||
    firstLineText === result.metadata?.documentTitle ||
    result.lines[0]?.type === 'HEADER'
  );

  if (config.documentTitle && !isFirstLineTitle && config.documentTitle !== 'தமிழ் ஆவணம்' && config.documentTitle !== 'Tamil Document') {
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
            font: primaryFont,
            color: '1A202C'
          })
        ]
      })
    );
  }

  // 3. Metadata Table (Order No, Date, Department, Subject, Reference)
  if (config.includeDocumentMetadata && (result.metadata?.orderNumber || result.metadata?.department || result.metadata?.subject)) {
    const metaRows: TableRow[] = [];

    if (result.metadata.department) {
      metaRows.push(createMetaRow('துறை / Department', result.metadata.department, primaryFont, halfPoints));
    }
    if (result.metadata.orderNumber) {
      metaRows.push(createMetaRow('அரசாணை எண் / Order No', result.metadata.orderNumber, primaryFont, halfPoints));
    }
    if (result.metadata.dateStr) {
      metaRows.push(createMetaRow('நாள் / Date', result.metadata.dateStr, primaryFont, halfPoints));
    }
    if (result.metadata.subject) {
      metaRows.push(createMetaRow('பொருள் / Subject', result.metadata.subject, primaryFont, halfPoints));
    }
    if (result.metadata.reference) {
      metaRows.push(createMetaRow('பார்வை / Reference', result.metadata.reference, primaryFont, halfPoints));
    }

    if (metaRows.length > 0) {
      const metaTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: metaRows
      });
      docChildren.push(metaTable);
      docChildren.push(new Paragraph({ spacing: { before: 180, after: 120 }, children: [] }));
    }
  }

  // 4. Document Body Lines & Tables
  let tableRendered = false;

  for (let i = 0; i < result.lines.length; i++) {
    const line = result.lines[i];
    const textTrim = line.tamilText.trim();

    // Check if line represents a table or if tables should be rendered
    if (line.type === 'TABLE_ROW' || textTrim.includes('|')) {
      // If we haven't rendered structured tables yet and result.tables exists
      if (!tableRendered && result.tables && result.tables.length > 0) {
        for (const tbl of result.tables) {
          if (tbl.caption) {
            docChildren.push(
              new Paragraph({
                spacing: { before: 140, after: 60 },
                children: [
                  new TextRun({
                    text: tbl.caption,
                    bold: true,
                    size: halfPoints,
                    font: primaryFont
                  })
                ]
              })
            );
          }

          const tableRows: TableRow[] = [];
          if (tbl.headers && tbl.headers.length > 0) {
            tableRows.push(
              new TableRow({
                tableHeader: true,
                children: tbl.headers.map(
                  (h) =>
                    new TableCell({
                      shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({
                              text: h,
                              bold: true,
                              size: halfPoints,
                              font: primaryFont,
                              color: '0F172A'
                            })
                          ]
                        })
                      ]
                    })
                )
              })
            );
          }

          for (const row of tbl.rows) {
            tableRows.push(
              new TableRow({
                children: row.map(
                  (cell) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: cell || ' ',
                              size: halfPoints,
                              font: primaryFont,
                              color: '1E293B'
                            })
                          ]
                        })
                      ]
                    })
                )
              })
            );
          }

          docChildren.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: tableRows
            })
          );
          docChildren.push(new Paragraph({ spacing: { before: 120, after: 60 }, children: [] }));
        }
        tableRendered = true;
      }
      continue;
    }

    // Centered or Form Header lines (e.g. "உறுதிமொழி படிவம்" or "(அல்லது)")
    const isCenteredHeader =
      line.type === 'HEADER' ||
      i === 0 ||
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
          children: [
            new TextRun({
              text: line.tamilText,
              bold: true,
              size: i === 0 ? halfPoints + 4 : halfPoints + 1,
              font: primaryFont,
              color: '0F172A'
            })
          ]
        })
      );
    } else if (line.type === 'SIGNATURE') {
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 240, after: 80 },
          children: [
            new TextRun({
              text: line.tamilText,
              bold: true,
              size: halfPoints,
              font: primaryFont,
              color: '1E293B'
            })
          ]
        })
      );
    } else if (line.type === 'REFERENCE' || line.type === 'SUBJECT') {
      docChildren.push(
        new Paragraph({
          spacing: { before: 100, after: 80 },
          children: [
            new TextRun({
              text: line.tamilText,
              bold: true,
              size: halfPoints,
              font: primaryFont,
              color: '1E293B'
            })
          ]
        })
      );
    } else {
      // Standard Paragraph
      docChildren.push(
        new Paragraph({
          spacing: { before: 80, after: 80, line: Math.round(config.lineSpacing * 240) },
          children: [
            new TextRun({
              text: line.tamilText,
              bold: isUnderlined,
              underline: isUnderlined ? {} : undefined,
              size: halfPoints,
              font: primaryFont,
              color: '1E293B'
            })
          ]
        })
      );
    }
  }

  // 5. Render Structured Tables (if not yet rendered inline)
  if (!tableRendered && result.tables && result.tables.length > 0) {
    for (const tbl of result.tables) {
      if (tbl.caption) {
        docChildren.push(
          new Paragraph({
            spacing: { before: 180, after: 80 },
            children: [
              new TextRun({
                text: tbl.caption,
                bold: true,
                size: halfPoints,
                font: primaryFont
              })
            ]
          })
        );
      }

      const tableRows: TableRow[] = [];

      // Header row
      if (tbl.headers && tbl.headers.length > 0) {
        tableRows.push(
          new TableRow({
            tableHeader: true,
            children: tbl.headers.map(
              (h) =>
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({
                          text: h,
                          bold: true,
                          size: halfPoints,
                          font: primaryFont,
                          color: '0F172A'
                        })
                      ]
                    })
                  ]
                })
            )
          })
        );
      }

      // Data rows
      for (const row of tbl.rows) {
        tableRows.push(
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cell || ' ',
                          size: halfPoints,
                          font: primaryFont,
                          color: '1E293B'
                        })
                      ]
                    })
                  ]
                })
            )
          })
        );
      }

      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows
        })
      );
      docChildren.push(new Paragraph({ spacing: { before: 140, after: 60 }, children: [] }));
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
            font: primaryFont,
            color: '2B6CB0'
          })
        ]
      })
    );

    const glossRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          createHeaderCell('தமிழ் சொல் / Tamil Term', primaryFont, halfPoints),
          createHeaderCell('ISO 15919 Transliteration', primaryFont, halfPoints),
          createHeaderCell('பொருள் / Official English Meaning', primaryFont, halfPoints)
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
            createBodyCell(term, primaryFont, halfPoints, true),
            createBodyCell(data.iso, 'Courier New', halfPoints - 2, false),
            createBodyCell(data.meaning, primaryFont, halfPoints - 2, false)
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

  // Create the final Document
  const doc = new Document({
    title: config.documentTitle || 'Tamil Unicode Document',
    description: 'Converted from legacy Tamil document using OCR ensemble and deterministic font conversion.',
    sections: [
      {
        properties: {
          page: {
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
                    text: 'Tamil Unicode Export (UTF-8)',
                    size: 16,
                    color: '718096',
                    font: primaryFont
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
                    font: primaryFont,
                    color: '718096'
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 18,
                    font: primaryFont,
                    color: '718096'
                  }),
                  new TextRun({
                    text: ' / ',
                    size: 18,
                    font: primaryFont,
                    color: '718096'
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 18,
                    font: primaryFont,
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

function createMetaRow(label: string, value: string, font: string, halfPoints: number): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 30, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill: 'F7FAFC' },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          bottom: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          left: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          right: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' }
        },
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: label,
                bold: true,
                size: halfPoints - 2,
                font,
                color: '4A5568'
              })
            ]
          })
        ]
      }),
      new TableCell({
        width: { size: 70, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          bottom: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          left: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          right: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' }
        },
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: value,
                size: halfPoints - 2,
                font,
                color: '1A202C'
              })
            ]
          })
        ]
      })
    ]
  });
}

function createHeaderCell(text: string, font: string, halfPoints: number): TableCell {
  return new TableCell({
    shading: { type: ShadingType.CLEAR, fill: 'EDF2F7' },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text,
            bold: true,
            size: halfPoints - 2,
            font,
            color: '2D3748'
          })
        ]
      })
    ]
  });
}

function createBodyCell(text: string, font: string, halfPoints: number, bold: boolean): TableCell {
  return new TableCell({
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text,
            bold,
            size: halfPoints,
            font,
            color: '2D3748'
          })
        ]
      })
    ]
  });
}
