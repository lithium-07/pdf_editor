import GlyphMark from './GlyphMark';

export default function Header({ children }) {
  return (
    <header className="flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <GlyphMark size={28} />
          <span className="font-semibold tracking-tight">Glyph</span>
        </div>
        {children}
      </div>
    </header>
  );
}
