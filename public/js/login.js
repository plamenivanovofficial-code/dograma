document.querySelector('#login').onsubmit = async e => {
  e.preventDefault(); const f = e.target, pw = f.elements.password; if (!pw) return;
  try {
    const r = await fetch('/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw.value }) });
    if (r.ok) return location.reload(); document.querySelector('#msg').textContent = (await r.json()).error;
  } catch { document.querySelector('#msg').textContent = 'Няма връзка със сървъра.'; }
};
