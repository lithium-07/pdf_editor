const colors = ['#000000', '#dc2626', '#2563eb', '#16a34a', '#ea580c', '#9333ea'];

export default function ToolSettings({ activeTool, settings, onSettingsChange }) {
  if (!activeTool || activeTool === 'select' || activeTool === 'erase') return null;

  return (
    <div className="absolute top-full left-0 mt-2 p-3 bg-neutral-900 border border-neutral-800 rounded-lg shadow-xl z-50 min-w-48">
      {activeTool === 'text' && (
        <div className="space-y-3">
          <div>
            <label className="text-xs text-neutral-500 block mb-1">Size: {settings.fontSize || 16}px</label>
            <input type="range" min="8" max="72" value={settings.fontSize || 16}
              onChange={e => onSettingsChange({ ...settings, fontSize: parseInt(e.target.value) })}
              className="w-full accent-white" />
          </div>
          <div>
            <label className="text-xs text-neutral-500 block mb-1">Color</label>
            <div className="flex gap-1">
              {colors.map(c => (
                <button key={c} onClick={() => onSettingsChange({ ...settings, color: c })}
                  className={`w-5 h-5 rounded-full border ${settings.color === c ? 'border-white' : 'border-transparent'}`}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
        </div>
      )}
      {activeTool === 'highlight' && (
        <div>
          <label className="text-xs text-neutral-500 block mb-1">Highlight Color</label>
          <div className="flex gap-1">
            {['rgba(255,255,0,0.3)', 'rgba(0,255,0,0.3)', 'rgba(0,200,255,0.3)', 'rgba(255,100,200,0.3)'].map(c => (
              <button key={c} onClick={() => onSettingsChange({ ...settings, color: c })}
                className={`w-6 h-6 rounded border ${settings.color === c ? 'border-white' : 'border-transparent'}`}
                style={{ backgroundColor: c }} />
            ))}
          </div>
        </div>
      )}
      {(activeTool === 'signature' || activeTool === 'image') && (
        <p className="text-xs text-neutral-400">Click on the page to place</p>
      )}
    </div>
  );
}
