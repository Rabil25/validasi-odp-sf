'use strict';
const BATAS_AKURASI = 30;     // meter
const BATAS_JARAK = 250;      // meter, lebih dari ini catatan wajib diisi
const $ = id => document.getElementById(id);
const LAYAR = ['layarMasuk', 'layarTugas', 'layarKamera', 'layarCek', 'layarSelesai'];

const st = {
  sf: simpanan('sf'), tugas: [], posisi: null, pilihan: null, foto: null, fotoPosisi: null, aliran: null, pantau: null,
};

function simpanan(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem('vo_' + k) || 'null');
    if (v === null) localStorage.removeItem('vo_' + k); else localStorage.setItem('vo_' + k, JSON.stringify(v));
  } catch (e) { return null; }
}
function tampil(id) {
  LAYAR.forEach(x => $(x).classList.toggle('sembunyi', x !== id));
  $('btnKeluar').classList.toggle('sembunyi', id === 'layarMasuk');
  window.scrollTo(0, 0);
}
function meter(a, b, c, d) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const teksJarak = m => m == null ? '' : m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
const amanHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function panggil(isi) {
  const r = await fetch(window.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(isi), redirect: 'follow' });
  if (!r.ok) throw new Error('Server ' + r.status);
  return r.json();
}

// ── GPS ──────────────────────────────────────────────
function mulaiGps() {
  if (st.pantau != null || !navigator.geolocation) return;
  st.pantau = navigator.geolocation.watchPosition(p => {
    st.posisi = { lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy, ts: Date.now() };
    perbaruiGps();
  }, e => {
    $('infoGps').textContent = 'GPS belum aktif: ' + (e.code === 1 ? 'izinkan akses lokasi di browser.' : e.message);
    $('gpsTeks').textContent = 'GPS belum aktif'; $('btnJepret').disabled = true;
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
function perbaruiGps() {
  const p = st.posisi; if (!p) return;
  const a = Math.round(p.akurasi), siap = a <= BATAS_AKURASI;
  const kasar = a > 500;
  const saran = 'Sepertinya lokasi kamu diatur ke Perkiraan. Ubah ke Presisi: Setelan HP → Aplikasi → Chrome → Izin → Lokasi → nyalakan "Gunakan lokasi akurat".';
  $('infoGps').textContent = kasar ? `Ketepatan GPS ±${a} meter. ${saran}` : `Posisi kamu: ketepatan GPS ±${a} meter`;
  $('infoGps').style.color = kasar ? 'var(--merah)' : '';
  $('gpsTeks').textContent = `GPS ±${a} meter`;
  $('gpsSaran').textContent = kasar ? saran : '';
  $('gpsSaran').classList.toggle('sembunyi', !kasar);
  $('gpsLencana').textContent = siap ? 'Siap' : 'Belum tepat';
  $('gpsLencana').className = 'lencana ' + (siap ? 'ok' : 'waspada');
  $('btnJepret').disabled = !siap;
  if (!$('layarTugas').classList.contains('sembunyi')) gambarDaftar();
}

// ── Masuk ────────────────────────────────────────────
async function masuk() {
  const id = $('inId').value.trim().toUpperCase();
  $('salahMasuk').textContent = '';
  if (!id) { $('salahMasuk').textContent = 'Isi ID SF dulu.'; return; }
  $('btnMasuk').disabled = true; $('btnMasuk').textContent = 'Memeriksa…';
  try {
    const r = await panggil({ aksi: 'login', idSf: id });
    if (!r.ok) { $('salahMasuk').textContent = r.pesan; return; }
    st.sf = { id: r.idSf, nama: r.nama }; simpanan('sf', st.sf);
    bukaTugas();
  } catch (e) { $('salahMasuk').textContent = 'Tidak bisa terhubung ke server. Periksa sinyal lalu coba lagi.'; }
  finally { $('btnMasuk').disabled = false; $('btnMasuk').textContent = 'Masuk'; }
}
function keluar() {
  if (!confirm('Keluar dari aplikasi?')) return;
  simpanan('sf', null); simpanan('tugas', null); st.sf = null; st.tugas = [];
  $('subjudul').textContent = 'Foto ODP di lapangan'; tampil('layarMasuk');
}

// ── Tugas ────────────────────────────────────────────
async function bukaTugas() {
  $('subjudul').textContent = st.sf.nama + ' · ' + st.sf.id;
  $('halo').textContent = 'Halo, ' + st.sf.nama.split(' ')[0];
  tampil('layarTugas'); mulaiGps();
  const tersimpan = simpanan('tugas');
  if (tersimpan && tersimpan.tanggal === hariIni() && tersimpan.idSf === st.sf.id) { st.tugas = tersimpan.tugas; gambarDaftar(); }
  await muatTugas();
}
const hariIni = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
async function muatTugas() {
  $('btnMuat').disabled = true; $('btnMuat').textContent = 'Memuat…';
  try {
    const r = await panggil({ aksi: 'tugas', idSf: st.sf.id });
    if (!r.ok) { if (r.keluar) { simpanan('sf', null); tampil('layarMasuk'); } alert(r.pesan); return; }
    const terkirimLokal = new Set((simpanan('selesaiLokal') || []).filter(x => x.t === r.tanggal).map(x => x.odp));
    st.tugas = r.tugas.map(t => ({ ...t, selesai: t.selesai || terkirimLokal.has(t.odp) }));
    simpanan('tugas', { tanggal: r.tanggal, idSf: st.sf.id, tugas: st.tugas });
    gambarDaftar();
  } catch (e) { if (!st.tugas.length) $('daftar').innerHTML = '<div class="pesan waspada">Tugas belum bisa dimuat. Periksa sinyal lalu tekan Muat ulang.</div>'; }
  finally { $('btnMuat').disabled = false; $('btnMuat').textContent = 'Muat ulang tugas'; }
}
function gambarDaftar() {
  const t = st.tugas, sel = t.filter(x => x.selesai).length, q = $('cari').value.trim().toUpperCase();
  $('hitung').textContent = `${sel}/${t.length}`;
  $('batang').style.width = t.length ? (sel / t.length * 100) + '%' : '0';
  if (!t.length) { $('daftar').innerHTML = '<div class="kartu abu">Tidak ada ODP di DJP kamu hari ini. Kalau lewat ODP lain, isi namanya di bawah.</div>'; return; }
  const p = st.posisi;
  const isi = t.map(x => ({ ...x, j: p && x.lat ? meter(p.lat, p.lng, x.lat, x.lng) : null }))
    .filter(x => !q || x.odp.toUpperCase().includes(q) || String(x.desa).toUpperCase().includes(q))
    .sort((a, b) => (a.selesai - b.selesai) || ((a.j ?? 1e12) - (b.j ?? 1e12)));
  $('daftar').innerHTML = isi.map(x => `
    <div class="baris ${x.selesai ? 'selesai' : ''}" role="button" tabindex="0" data-odp="${amanHtml(x.odp)}">
      <div><b>${x.selesai ? '✓ ' : ''}${amanHtml(x.odp)}</b><div class="ket">${amanHtml(x.desa)}${x.kec ? ', ' + amanHtml(x.kec) : ''}</div>${x.oleh ? `<div class="ket">Sudah divalidasi: ${amanHtml(x.oleh)}</div>` : ''}</div>
      <span class="jarak">${x.selesai ? 'Selesai' : teksJarak(x.j)}</span>
    </div>`).join('');
}
function pilihOdp(odp, diluarDjp) {
  const t = st.tugas.find(x => x.odp === odp);
  if (t && t.selesai && !confirm(`${odp} sudah divalidasi${t.oleh ? ' oleh ' + t.oleh : ''}.\n\nFoto lagi? Kalau kamu sendiri yang memotret hari ini, data lama akan diganti.`)) return;
  st.pilihan = t ? { ...t, diluarDjp: false } : { odp, lat: null, lng: null, diluarDjp: !!diluarDjp };
  bukaKamera();
}

// ── Kamera ───────────────────────────────────────────
async function bukaKamera() {
  $('kamOdp').textContent = st.pilihan.odp;
  tampil('layarKamera'); mulaiGps(); perbaruiGps();
  try {
    st.aliran = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    $('video').srcObject = st.aliran;
  } catch (e) {
    alert('Kamera tidak bisa dibuka. Izinkan akses kamera di browser, lalu coba lagi.');
    tutupKamera(); tampil('layarTugas');
  }
}
function tutupKamera() {
  if (st.aliran) st.aliran.getTracks().forEach(t => t.stop());
  st.aliran = null; $('video').srcObject = null;
}
const LOGO = new Image(); LOGO.src = 'logo.png';
function jepret() {
  const v = $('video'), p = st.posisi;
  if (!v.videoWidth || !p) return;
  const lebar = Math.min(1280, v.videoWidth), tinggi = Math.round(v.videoHeight * lebar / v.videoWidth);
  const c = $('kanvas'); c.width = lebar; c.height = tinggi;
  const g = c.getContext('2d'); g.drawImage(v, 0, 0, lebar, tinggi);
  const waktu = new Date(), wStr = waktu.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
  const baris = [st.pilihan.odp, `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}  (±${Math.round(p.akurasi)} m)`, `${wStr} · ${st.sf.nama} (${st.sf.id})`, 'Validasi ODP · dibuat oleh Rabilrez'];
  const uk = Math.round(lebar / 34), pad = Math.round(uk * 0.6), h = baris.length * uk * 1.35 + pad * 2;
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, tinggi - h, lebar, h);
  g.fillStyle = '#fff'; g.textBaseline = 'top';
  baris.forEach((t, i) => {
    const akhir = i === baris.length - 1;
    g.font = `${i === 0 ? 'bold ' : ''}${akhir ? Math.round(uk * 0.8) : uk}px sans-serif`;
    g.fillStyle = akhir ? '#e8c77a' : '#fff';
    g.fillText(t, pad, tinggi - h + pad + i * uk * 1.35);
  });
  if (LOGO.complete && LOGO.naturalWidth) {   // logo di pojok kanan atas stempel
    const lh = Math.round(uk * 1.5), lw = Math.round(LOGO.naturalWidth * lh / LOGO.naturalHeight), lp = Math.round(uk * 0.35);
    const x = lebar - lw - pad - lp * 2, y = tinggi - h + pad;
    g.fillStyle = '#f3e6c8'; g.fillRect(x, y, lw + lp * 2, lh + lp * 2);
    g.drawImage(LOGO, x + lp, y + lp, lw, lh);
  }
  st.foto = c.toDataURL('image/jpeg', 0.72);
  st.fotoPosisi = { ...p, waktu: waktu.toISOString() };
  tutupKamera(); bukaCek();
}

// ── Cek ──────────────────────────────────────────────
function bukaCek() {
  const p = st.fotoPosisi, o = st.pilihan;
  $('cekOdp').textContent = o.odp;
  $('hasilFoto').src = st.foto;
  $('cekTitik').textContent = `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
  $('cekAkurasi').textContent = `±${Math.round(p.akurasi)} meter`;
  const j = o.lat ? meter(p.lat, p.lng, o.lat, o.lng) : null;
  st.jarak = j;
  $('cekJarak').textContent = j == null ? 'Tidak ada titik di data' : teksJarak(j);
  $('cekJarak').style.color = j != null && j > BATAS_JARAK ? 'var(--merah)' : 'var(--hijau)';
  const jauh = j != null && j > BATAS_JARAK;
  $('cekPeringatan').classList.toggle('sembunyi', !jauh && !o.diluarDjp);
  $('cekPeringatan').textContent = jauh ? `Titik foto ${teksJarak(j)} dari titik di data. Pastikan ODP-nya benar, lalu tulis catatan.` : 'ODP ini tidak ada di DJP kamu hari ini. Tetap bisa dikirim.';
  $('lblCatatan').textContent = jauh ? 'Catatan (wajib karena jaraknya jauh)' : 'Catatan (tidak wajib)';
  $('inCatatan').value = ''; $('salahCek').textContent = '';
  tampil('layarCek');
}
function buatKiriman() {
  const p = st.fotoPosisi, o = st.pilihan;
  return {
    aksi: 'kirim', idSf: st.sf.id, idKirim: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
    odp: o.odp, lat: p.lat, lng: p.lng, akurasi: p.akurasi, waktu: new Date(new Date(p.waktu).getTime() + 7 * 3600e3).toISOString(),
    latRef: o.lat, lngRef: o.lng, diluarDjp: o.diluarDjp, catatan: $('inCatatan').value.trim(), foto: st.foto,
  };
}
async function kirim() {
  $('salahCek').textContent = '';
  if (st.jarak != null && st.jarak > BATAS_JARAK && !$('inCatatan').value.trim()) { $('salahCek').textContent = 'Tulis catatan dulu karena jaraknya jauh dari titik di data.'; $('inCatatan').focus(); return; }
  const k = buatKiriman();
  $('btnKirim').disabled = true; $('btnKirim').textContent = 'Mengirim…';
  let terkirim = false;
  let diganti = false;
  try { const r = await panggil(k); if (!r.ok) { $('salahCek').textContent = r.pesan; return; } terkirim = true; diganti = !!r.ganti; }
  catch (e) { tambahAntrean(k); }
  finally { $('btnKirim').disabled = false; $('btnKirim').textContent = 'Kirim'; }
  tandaiSelesai(k.odp);
  $('selesaiJudul').textContent = terkirim ? 'Tercatat' : 'Disimpan di HP';
  $('selesaiKet').textContent = terkirim ? (diganti ? 'Data hari ini untuk ODP ini sudah diganti dengan foto baru.' : 'Data masuk ke spreadsheet dan foto tersimpan di Drive.') : 'Sinyal sedang tidak ada. Data akan terkirim otomatis saat sinyal kembali. Jangan hapus data browser.';
  const b = berikutnya();
  $('btnLanjut').textContent = b ? `Lanjut ke ${b.odp}${b.j != null ? ' · ' + teksJarak(b.j) : ''}` : 'Semua tugas hari ini selesai';
  $('btnLanjut').disabled = !b; st.berikut = b;
  tampil('layarSelesai');
}
function tandaiSelesai(odp) {
  st.tugas.forEach(t => { if (t.odp === odp) t.selesai = true; });
  const t = simpanan('tugas'); if (t) { t.tugas = st.tugas; simpanan('tugas', t); }
  const l = (simpanan('selesaiLokal') || []).filter(x => x.t === hariIni()); l.push({ t: hariIni(), odp }); simpanan('selesaiLokal', l);
}
function berikutnya() {
  const p = st.posisi;
  return st.tugas.filter(x => !x.selesai).map(x => ({ ...x, j: p && x.lat ? meter(p.lat, p.lng, x.lat, x.lng) : null }))
    .sort((a, b) => (a.j ?? 1e12) - (b.j ?? 1e12))[0] || null;
}

// ── Antrean saat tidak ada sinyal ────────────────────
function tambahAntrean(k) {
  const a = simpanan('antrean') || []; a.push(k);
  try { simpanan('antrean', a); } catch (e) { alert('Memori HP penuh, foto tidak bisa disimpan. Kirim saat ada sinyal.'); }
  gambarAntrean();
}
function gambarAntrean() {
  const n = (simpanan('antrean') || []).length;
  $('antrean').classList.toggle('sembunyi', !n);
  $('antrean').textContent = `${n} foto menunggu sinyal untuk dikirim.`;
}
let sedangKirimAntrean = false;
async function kirimAntrean() {
  if (sedangKirimAntrean || !navigator.onLine) return;
  sedangKirimAntrean = true;
  try {
    let a = simpanan('antrean') || [];
    while (a.length) {
      const r = await panggil(a[0]).catch(() => null);
      if (!r) break;
      a = (simpanan('antrean') || []).slice(1); simpanan('antrean', a); gambarAntrean();
    }
  } finally { sedangKirimAntrean = false; gambarAntrean(); }
}

// ── Pasang tombol ────────────────────────────────────
$('btnMasuk').onclick = masuk;
$('inId').addEventListener('keydown', e => { if (e.key === 'Enter') masuk(); });
$('inId').addEventListener('input', () => { $('salahMasuk').textContent = ''; });
$('btnKeluar').onclick = keluar;
$('btnMuat').onclick = muatTugas;
$('cari').oninput = gambarDaftar;
$('daftar').addEventListener('click', e => { const b = e.target.closest('[data-odp]'); if (b) pilihOdp(b.dataset.odp); });
$('daftar').addEventListener('keydown', e => { const b = e.target.closest('[data-odp]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pilihOdp(b.dataset.odp); } });
$('btnLain').onclick = () => {
  const v = $('inLain').value.trim().toUpperCase().replace(/\s+/g, '');
  if (!/^ODP-[A-Z]{3}-[A-Z]{2,3}\/\d+$/.test(v)) { alert('Tulis nama ODP lengkap, contoh ODP-BDU-FA/024'); return; }
  $('inLain').value = ''; pilihOdp(v, true);
};
$('btnBatalKam').onclick = () => { tutupKamera(); tampil('layarTugas'); gambarDaftar(); };
$('btnJepret').onclick = jepret;
$('btnUlang').onclick = bukaKamera;
$('btnKirim').onclick = kirim;
$('inCatatan').oninput = () => { $('salahCek').textContent = ''; };
$('btnLanjut').onclick = () => { if (st.berikut) pilihOdp(st.berikut.odp); };
$('btnKeDaftar').onclick = () => { tampil('layarTugas'); gambarDaftar(); };
window.addEventListener('online', kirimAntrean);
setInterval(kirimAntrean, 60000);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
gambarAntrean(); kirimAntrean();
if (st.sf) bukaTugas(); else tampil('layarMasuk');
