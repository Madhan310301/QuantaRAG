import { useEffect, useRef, useState } from 'react';
import { DEFAULT_MODEL, type AiSettings } from '@/lib/gemini';

export function AiDialog({ open, settings, onSave, onClose }: { open: boolean; settings: AiSettings | null; onSave: (s: AiSettings | null) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState('');
  const [model, setModel] = useState(DEFAULT_MODEL);

  useEffect(() => {
    if (open) {
      setKey(settings?.key ?? '');
      setModel(settings?.model ?? DEFAULT_MODEL);
      dialog.current?.showModal();
    } else dialog.current?.close();
  }, [open, settings]);

  return (
    <dialog ref={dialog} className="ai-dialog" onClose={onClose} aria-labelledby="ai-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(key.trim() ? { key: key.trim(), model: model.trim() || DEFAULT_MODEL } : null);
          onClose();
        }}
      >
        <h2 id="ai-title">Explanations by Gemini</h2>
        <p>
          QuantaRAG works without AI. If you add your own Gemini key, it can also explain an answer in plain words. You can make a key in Google AI Studio.
        </p>
        <p>Your question and the matching lines from your PDFs are then sent to Google. On Google’s free plan, Google may use them to improve its products. Don’t use it with private documents.</p>
        <label htmlFor="ai-key">Gemini API key</label>
        <input id="ai-key" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
        <p className="small">The key is kept in this browser and sent only to Google. Don’t save it on a shared computer.</p>
        <label htmlFor="ai-model">Model</label>
        <input id="ai-model" type="text" autoComplete="off" spellCheck={false} value={model} onChange={(e) => setModel(e.target.value)} />
        <div className="row">
          <button type="submit" className="main">
            Save
          </button>
          <button type="button" className="quiet" onClick={onClose}>
            Cancel
          </button>
          {settings && (
            <button
              type="button"
              className="quiet"
              onClick={() => {
                onSave(null);
                onClose();
              }}
            >
              Remove key
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
