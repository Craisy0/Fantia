// Memoria del browser: si chiede di non cancellarla per liberare spazio (Safari la concede alle app aggiunte alla Home).
// Il risultato non si può garantire né mostrare con certezza: per questo l'app propone anche i backup.
export async function keepStorage() {
  try {
    if (!navigator.storage?.persist) return false;
    return Boolean((await navigator.storage.persisted?.()) || (await navigator.storage.persist()));
  } catch {
    return false;
  }
}
