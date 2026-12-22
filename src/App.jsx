import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Header from './components/Header';
import UploadArea from './components/UploadArea';
import { getAllDocuments, deleteDocument } from './utils/storage';

// The editor (pdf.js, pdf-lib, Fabric) is most of the app's code. The start
// screen loads without it, fetches it in the background, and shows it once
// a document is opened.
const loadEditor = () => import('./Editor');
const Editor = lazy(loadEditor);

export default function App() {
  const [session, setSession] = useState(null); // { id, files } | { id, record }
  const [recentDocs, setRecentDocs] = useState([]);
  const [error, setError] = useState(null);

  const refreshRecent = useCallback(() => getAllDocuments().then(setRecentDocs).catch(() => {}), []);
  useEffect(() => { refreshRecent(); }, [refreshRecent]);

  useEffect(() => {
    if (session) return undefined;
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const handle = idle(() => { loadEditor().catch(() => {}); });
    return () => cancel(handle);
  }, [session]);

  const open = what => { setError(null); setSession({ id: Date.now(), ...what }); };
  const close = useCallback(() => { setSession(null); refreshRecent(); }, [refreshRecent]);
  const failed = useCallback(message => { setError(message); setSession(null); refreshRecent(); }, [refreshRecent]);

  if (session) {
    return (
      <Suspense fallback={<Loading />}>
        <Editor key={session.id} session={session} onClose={close} onOpenError={failed} />
      </Suspense>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Header />
      <main className="flex flex-1 overflow-hidden">
        <UploadArea
          onFileSelect={files => open({ files })}
          recentDocuments={recentDocs}
          onLoadRecent={record => open({ record })}
          onDeleteRecent={async id => { await deleteDocument(id); refreshRecent(); }}
          error={error}
        />
      </main>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Header />
      <div className="flex flex-1 items-center justify-center gap-2 text-neutral-400" role="status">
        <Loader2 size={20} className="animate-spin" />Opening…
      </div>
    </div>
  );
}
