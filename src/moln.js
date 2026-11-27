// Molnlagring av foton i Supabase. Adress och publik nyckel ligger i public/moln.json.
// Familjekoden skrivs in på historiksidan och sparas i webbläsaren.
let config;

async function getConfig() {
  config ??= await fetch('./moln.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}));
  return config.url && config.key ? config : null;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Ladda upp ett foto. Returnerar true om det hamnade i molnet. */
export async function uploadPhoto(blob, by, version) {
  const cfg = await getConfig();
  const kod = localStorage.getItem('jans-spel-kod');
  if (!cfg || !kod) return false;
  const res = await fetch(`${cfg.url}/rest/v1/rpc/spara_foto`, {
    method: 'POST',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_kod: kod, p_version: version, p_av: by, p_bild: await blobToDataUrl(blob) }),
  });
  return res.ok;
}
