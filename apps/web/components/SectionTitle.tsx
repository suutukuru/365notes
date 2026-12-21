/** 見出し：小さな英字（飾り）の下に日本語。ほんどこの「英＋日」の見出しに合わせる */
export function SectionTitle({ en, children, aside }: { en: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h2 className="section-title">
      <span className="section-title__label">
        <span className="eyebrow" aria-hidden>
          {en}
        </span>
        <span>{children}</span>
      </span>
      {aside}
    </h2>
  );
}
