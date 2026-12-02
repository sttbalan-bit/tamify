import React, { useMemo } from 'react';
import { parseOfficialLetter } from '../lib/officialLetter';

/**
 * A4-style preview of an official letter in the same layout as the exported .docx
 * (address columns, boxed ந.க.எண் / நாள், hanging பொருள் / பார்வை, signature on the right).
 * Always shown on white "paper" in both app themes.
 */
export const LetterPreview: React.FC<{ text: string }> = ({ text }) => {
  const L = useMemo(() => parseOfficialLetter(text), [text]);
  const english = /^\s*From\b/i.test(text);
  const lab = english
    ? { from: 'From', to: 'To', ref: 'Rc.No.', date: 'Date', sub: 'Sub', refs: 'Ref', encl: 'Encl', copy: 'Copy to' }
    : { from: 'அனுப்புநர்', to: 'பெறுநர்', ref: 'ந.க.எண்', date: 'நாள்', sub: 'பொருள்', refs: 'பார்வை', encl: 'இணைப்பு', copy: 'நகல்' };

  return (
    <div className="overflow-x-auto rounded-xl bg-overlay/[0.04] p-3 sm:p-5">
      <div
        lang="ta"
        className="mx-auto bg-white text-black shadow-xl ring-1 ring-black/10 font-tamil"
        style={{ width: 'min(100%, 680px)', minWidth: 520, padding: '48px 40px 56px 46px', fontSize: 13, lineHeight: 1.55, fontFamily: "'TAU-Marutham', 'Noto Sans Tamil', 'Nirmala UI', sans-serif" }}
      >
        {/* Address columns */}
        <div className="grid" style={{ gridTemplateColumns: '61% 39%' }}>
          <div>
            <p className="mb-2">{lab.from}</p>
            {L.fromLines.map((l, i) => (
              <p key={i} className="mb-1">{l}</p>
            ))}
          </div>
          <div>
            <p className="mb-2">{lab.to}</p>
            {L.toLines.map((l, i) => (
              <p key={i} className="mb-1">{l}</p>
            ))}
          </div>
        </div>

        {/* Boxed reference line */}
        <div className="flex justify-between border-[1.5px] border-black rounded-md px-3 py-1 mt-6 mb-7" style={{ marginLeft: '12%', marginRight: '10%' }}>
          <span>
            {lab.ref}: {L.refNo}
          </span>
          <span>
            {lab.date}: {L.date}
          </span>
        </div>

        {L.salutation && <p className="mb-2">{L.salutation}</p>}

        {L.subject && (
          <div className="flex text-justify mb-2" style={{ paddingLeft: '13.7%' }}>
            <span className="shrink-0" style={{ width: 90 }}>
              {lab.sub}:
            </span>
            <span>{L.subject}</span>
          </div>
        )}
        {L.references.map((r, i) => (
          <div key={i} className="flex text-justify mb-2" style={{ paddingLeft: '13.7%' }}>
            <span className="shrink-0" style={{ width: 90 }}>
              {i === 0 ? `${lab.refs}:` : ''}
            </span>
            <span>{L.references.length > 1 ? `${i + 1}. ${r.replace(/^\d+[.)]\s*/, '')}` : r}</span>
          </div>
        ))}

        <p className="text-center my-5 tracking-widest">**********</p>

        {L.body.map((para, i) => (
          <p key={i} className="text-justify mb-3" style={{ textIndent: 40 }}>
            {para}
          </p>
        ))}

        <div className="grid mt-10" style={{ gridTemplateColumns: '64% 36%' }}>
          <div>{L.enclosure && `${lab.encl}: ${L.enclosure}`}</div>
          <div>
            {L.signatureLines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </div>
        </div>

        {L.copyTo.length > 0 && (
          <div className="mt-8">
            <p>{lab.copy}:</p>
            {L.copyTo.map((c, i) => (
              <p key={i}>{c}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
