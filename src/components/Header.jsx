import { FileText } from 'lucide-react';

export default function Header({ children }) {
  return (
    <header className="flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-white"><FileText size={16} className="text-black" /></div>
          <span className="font-semibold">PDF Studio</span>
        </div>
        {children}
      </div>
    </header>
  );
}
