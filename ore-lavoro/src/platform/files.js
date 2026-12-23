// Salvataggio di un file: condivisione su Android, pannello di condivisione o download nel browser.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export async function exportFile(name, text) {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: name, files: [uri], dialogTitle: 'Salva il backup' });
    } catch (err) {
      if (!/cancel/i.test(String(err?.message))) throw err; // chiudere il pannello non è un errore
    }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Browser: apre il pannello di condivisione con il file (su iPhone offre «Salva su File» e iCloud Drive).
 * Va chiamata subito dentro il tocco dell'utente, senza attese prima: il browser altrimenti la rifiuta.
 * Risolve 'shared', 'cancelled' (pannello chiuso senza salvare) o 'unsupported' (il browser non condivide file).
 */
export async function shareFile(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  if (!navigator.canShare?.({ files: [file] })) return 'unsupported';
  try {
    await navigator.share({ files: [file], title: name });
    return 'shared';
  } catch (err) {
    return err?.name === 'AbortError' ? 'cancelled' : 'unsupported';
  }
}
