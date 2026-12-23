-- Tugas: kirim bertahap. Hasil yang sudah jadi bisa diperiksa dulu, sisanya tetap bisa dikerjakan.
-- tugas_file.nilai: null = belum dikirim, KIRIM = sedang diperiksa, SETUJU = sudah disetujui.
alter table public.tugas_file add column nilai text check (nilai in ('KIRIM','SETUJU'));
alter table public.tugas add column cek_sejak timestamptz;
create index tugas_file_nilai on public.tugas_file(tugas_id) where nilai = 'KIRIM';
update public.tugas_file f set nilai = 'SETUJU' from public.tugas t where t.id = f.tugas_id and t.status = 'SELESAI' and f.peran = 'HASIL' and f.status = 'AKTIF';

-- keadaan satu SKU: CEK (terkunci), SETUJU (terkunci), atau null
create function private.tugas_sku_kunci(p_tugas uuid, p_kode text, p_min int) returns text language sql stable security definer set search_path to '' as $$
  select case when bool_or(f.nilai = 'KIRIM') then 'CEK' when count(*) >= p_min and bool_and(f.nilai is not distinct from 'SETUJU' and f.status = 'AKTIF') then 'SETUJU' end
    from public.tugas_file f where f.tugas_id = p_tugas and f.sku = p_kode and f.peran = 'HASIL' and f.status in ('AKTIF','ULANG') $$;

create function public.tugas_kirim_sebagian(p_id uuid) returns int language plpgsql security definer set search_path to '' as $$
declare t public.tugas; n int; siapa uuid; s text;
begin
  t := private.tugas_kerja(p_id);
  if t.per_sku then
    with siap as (select k.kode from public.tugas_sku k join public.tugas_file f on f.tugas_id = k.tugas_id and f.sku = k.kode and f.peran = 'HASIL' and f.status in ('AKTIF','ULANG') where k.tugas_id = t.id
        group by k.kode having count(*) filter (where f.status = 'AKTIF') >= t.foto_min and not bool_or(f.status = 'ULANG') and bool_or(f.nilai is null)),
      u as (update public.tugas_file f set nilai = 'KIRIM' from siap where f.tugas_id = t.id and f.sku = siap.kode and f.peran = 'HASIL' and f.status = 'AKTIF' and f.nilai is null returning f.sku)
    select count(distinct sku) into n from u;
    if n = 0 then raise exception 'Belum ada SKU baru yang fotonya lengkap.'; end if;
  else
    with u as (update public.tugas_file set nilai = 'KIRIM' where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and nilai is null returning 1) select count(*) into n from u;
    if n = 0 then raise exception 'Belum ada hasil baru untuk dikirim.'; end if;
  end if;
  s := n || case when t.per_sku then ' SKU' else ' file' end;
  update public.tugas set cek_sejak = coalesce(cek_sejak, now()), ingat = ingat - 'CEK', diubah = now(),
    status = case when status = 'REVISI' and not exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then 'JALAN' else status end,
    catatan_revisi = case when exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then catatan_revisi end where id = t.id returning * into t;
  perform private.tugas_catat(t, auth.uid(), 'Mengirim sebagian', s);
  siapa := private.tugas_pemeriksa(t);
  if siapa <> t.penerima then perform private.tugas_beritahu(t.company_id, siapa, 'PERIKSA', s || ' siap diperiksa: ' || t.judul, t.penerima_nama || ' mengirim yang sudah jadi. Sisanya masih dikerjakan.', t.id); end if;
  return n;
end $$;

-- p_ids: file yang benar-benar dilihat pemeriksa (kiriman baru yang masuk sesudahnya tidak ikut dinilai)
create function public.tugas_periksa_sebagian(p_id uuid, p_setuju boolean, p_ids uuid[], p_ulang uuid[], p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), ''); n int := 0; m int; s text;
begin
  a := private.tugas_wajib('periksa');
  select * into t from public.tugas where id = p_id and company_id = a.cid for update;
  if t.id is null or private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa) is not true then raise exception 'Anda tidak bisa menilai tugas ini.' using errcode = '42501'; end if;
  if t.status not in ('BARU','JALAN','REVISI') then raise exception 'Keadaan tugas ini sudah berubah. Muat ulang halaman.'; end if;
  select count(*), count(distinct sku) into n, m from public.tugas_file where tugas_id = t.id and nilai = 'KIRIM' and status = 'AKTIF' and id = any(coalesce(p_ids, '{}'));
  if n = 0 then raise exception 'Kiriman ini sudah dinilai.'; end if;
  s := case when t.per_sku then m || ' SKU' else n || ' file' end;
  if p_setuju then
    update public.tugas_file set nilai = 'SETUJU' where tugas_id = t.id and nilai = 'KIRIM' and id = any(p_ids);
    perform private.tugas_catat(t, a.uid, 'Menyetujui sebagian', concat_ws('. ', s, c));
    if t.penerima <> a.uid then perform private.tugas_beritahu(a.cid, t.penerima, 'INFO', s || ' disetujui: ' || t.judul, coalesce(c, 'Lanjutkan sisanya.'), t.id); end if;
  else
    update public.tugas_file set status = 'ULANG', nilai = null where tugas_id = t.id and nilai = 'KIRIM' and id = any(p_ids) and id = any(coalesce(p_ulang, '{}'));
    get diagnostics n = row_count;
    if n = 0 and c is null then raise exception 'Tandai file yang harus diulang, atau tulis catatannya.'; end if;
    -- ada yang ditandai: sisanya dianggap disetujui. Hanya catatan: semuanya dibuka lagi untuk diperbaiki.
    update public.tugas_file set nilai = case when n > 0 then 'SETUJU' end where tugas_id = t.id and nilai = 'KIRIM' and id = any(p_ids);
    update public.tugas set status = 'REVISI', revisi = revisi + 1, catatan_revisi = c where id = t.id returning * into t;
    perform private.tugas_catat(t, a.uid, 'Mengembalikan untuk revisi', concat_ws('. ', case when n > 0 then n || ' file harus diulang' end, c));
    if t.penerima <> a.uid then perform private.tugas_beritahu(a.cid, t.penerima, 'REVISI', 'Perlu revisi: ' || t.judul, concat_ws('. ', case when n > 0 then n || ' file harus diulang' end, c), t.id); end if;
  end if;
  update public.tugas set diubah = now(), ingat = ingat - 'CEK', cek_sejak = case when exists (select 1 from public.tugas_file where tugas_id = t.id and nilai = 'KIRIM') then now() end where id = t.id;
end $$;


create or replace function private.tugas_json(t public.tugas) returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(t) - 'company_id' - 'ingat' || jsonb_build_object(
    'menunggu', case when t.status in ('BARU','JALAN','REVISI') then (select case when t.per_sku then count(distinct f.sku) else count(*) end from public.tugas_file f where f.tugas_id = t.id and f.nilai = 'KIRIM' and f.status = 'AKTIF') else 0 end,
    'panduan', (select count(*) from public.tugas_file f where f.grup_id = t.grup_id and f.peran = 'PANDUAN' and f.status = 'AKTIF'),
    'file', (select count(*) from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status in ('AKTIF','ULANG')),
    'gambar', (select coalesce(jsonb_agg(x.id), '[]') from (select f.id from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status = 'AKTIF' and f.bentuk = 'FILE' and f.mime like 'image/%' order by f.urut nulls last, f.dibuat limit 3) x)) $$;

create or replace function public.tugas_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; t public.tugas;
begin
  a := private.tugas_wajib();
  t := private.tugas_lihat(p_id, a.cid, a.uid, a.atur);
  return private.tugas_json(t) || jsonb_build_object('bisa_nilai', private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa), 'milik_saya', t.penerima = a.uid, 'atur', a.atur or t.dibuat_oleh = a.uid,
    'berkas', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'peran', f.peran, 'bentuk', f.bentuk, 'status', f.status, 'nama', f.nama, 'nama_asli', f.nama_asli, 'mime', f.mime, 'ukuran', f.ukuran, 'tautan', f.tautan, 'sku', f.sku, 'urut', f.urut, 'revisi', f.revisi, 'nilai', f.nilai, 'oleh', f.oleh_nama, 'dibuat', f.dibuat) order by f.peran desc, f.sku nulls last, f.urut nulls last, f.dibuat), '[]')
       from public.tugas_file f where f.grup_id = t.grup_id and (f.tugas_id = t.id or f.peran = 'PANDUAN') and f.status in ('AKTIF','ULANG')),
    'sku', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'kode', k.kode, 'nama', k.nama, 'dari_atasan', k.dari_atasan) order by k.urut, k.dibuat), '[]') from public.tugas_sku k where k.tugas_id = t.id),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('nama', l.nama, 'aksi', l.aksi, 'isi', l.isi, 'waktu', l.waktu) order by l.id desc), '[]') from public.tugas_log l where l.tugas_id = t.id),
    'teman', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nama', x.penerima_nama, 'status', x.status)), '[]') from public.tugas x where a.atur and x.grup_id = t.grup_id and x.id <> t.id));
end $$;

create or replace function public.tugas_file_hapus(p_file uuid) returns void language plpgsql security definer set search_path to '' as $$
declare f public.tugas_file; a record;
begin
  a := private.tugas_wajib();
  select * into f from public.tugas_file where id = p_file and company_id = a.cid and status in ('AKTIF','ULANG','MENGUNGGAH');
  if f.id is null then raise exception 'File tidak ditemukan.'; end if;
  if f.peran = 'PANDUAN' then if a.atur is not true then raise exception 'Hanya pembuat tugas yang bisa menghapus file panduan.' using errcode = '42501'; end if;
  else
    perform private.tugas_kerja(f.tugas_id);
    if f.nilai is not null then raise exception 'File ini sedang diperiksa atau sudah disetujui, jadi tidak bisa dihapus.'; end if;
  end if;
  update public.tugas_file set status = 'DIHAPUS' where id = f.id;
end $$;

create or replace function public.tugas_sku_ubah(p_sku uuid, p_kode text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare w record; k public.tugas_sku; t public.tugas; r record; ids jsonb; dasar text;
begin
  select * into k from public.tugas_sku where id = p_sku;
  if k.id is null then raise exception 'SKU tidak ditemukan.' using errcode = '42501'; end if;
  select * into w from private.tugas_sku_tulis(k.tugas_id); t := w.t;
  if k.dari_atasan and not w.atur then raise exception 'SKU ini dari atasan, jadi tidak bisa diganti.'; end if;
  if not w.atur and exists (select 1 from public.tugas_file where tugas_id = t.id and sku = k.kode and nilai is not null and status = 'AKTIF') then raise exception 'SKU ini sedang diperiksa atau sudah disetujui, jadi kodenya tidak bisa diganti.'; end if;
  select * into r from private.tugas_sku_rapi(t.company_id, p_kode);
  if r.kode is null then raise exception 'Isi kode SKU-nya.'; end if;
  -- kode sama: kembalikan filenya saja, supaya nama di Drive bisa dicoba lagi
  if r.kode = k.kode then return coalesce((select jsonb_agg(id) from public.tugas_file where tugas_id = t.id and sku = k.kode and bentuk = 'FILE' and status in ('AKTIF','ULANG')), '[]'); end if;
  if exists (select 1 from public.tugas_sku where tugas_id = t.id and kode = r.kode) then raise exception 'SKU % sudah ada di daftar.', r.kode; end if;
  if exists (select 1 from public.tugas_file where tugas_id = t.id and sku = k.kode and status = 'MENGUNGGAH' and dibuat > now() - interval '3 minutes') then raise exception 'Tunggu sampai fotonya selesai diunggah.'; end if;
  update public.tugas_sku set kode = r.kode, nama = r.nama where id = k.id;
  dasar := trim(regexp_replace(r.kode, '[\\/:*?"<>|[:cntrl:]]+', '-', 'g'));
  with u as (update public.tugas_file set sku = r.kode, nama = dasar || coalesce(substring(nama from '_[0-9]{2,}(?:_rev[0-9]+)?(?:[.][A-Za-z0-9]{1,8})?$'), '') where tugas_id = t.id and sku = k.kode returning id, status)
  select coalesce(jsonb_agg(id) filter (where status in ('AKTIF','ULANG')), '[]') into ids from u;
  perform private.tugas_catat(t, w.uid, 'Mengganti SKU', k.kode || ' menjadi ' || r.kode);
  return ids;
end $$;

create or replace function public.tugas_unggah_siap(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas; f public.tugas_file; g uuid := nullif(p->>'grup_id', '')::uuid; v_peran text := p->>'peran'; asli text := left(coalesce(nullif(trim(p->>'nama_asli'), ''), 'file'), 200); ext text; dasar text; k text; gt public.tugas_file; u int; rv int := 1; s public.tugas_pengaturan; bersih text := '[\\/:*?"<>|[:cntrl:]]+';
begin
  a := private.tugas_wajib();
  select * into s from public.tugas_pengaturan where company_id = a.cid;
  if coalesce(s.drive_status, 'belum') <> 'aktif' then raise exception 'Google Drive belum dihubungkan. Minta Pemilik menghubungkannya di Tugas, Pengaturan.'; end if;
  if coalesce((p->>'ukuran')::bigint, 0) not between 1 and 2147483648 then raise exception 'Ukuran file maksimal 2 GB.'; end if;
  ext := lower(substring(asli from '\.([A-Za-z0-9]{1,8})$'));
  if ext in ('exe','bat','cmd','com','scr','msi','js','vbs','ps1','jar','apk','html','htm','svg') then raise exception 'Jenis file .% tidak diizinkan.', ext; end if;
  if v_peran = 'PANDUAN' then
    if a.atur is not true then raise exception 'Hanya pembuat tugas yang bisa menambah file panduan.' using errcode = '42501'; end if;
    select * into t from public.tugas where grup_id = g and company_id = a.cid order by nomor limit 1;
    if t.id is null then raise exception 'Tugas tidak ditemukan.'; end if;
    if (select count(*) from public.tugas_file x where x.grup_id = g and x.peran = 'PANDUAN' and x.status = 'AKTIF') >= 30 then raise exception 'Maksimal 30 file panduan.'; end if;
    insert into public.tugas_file(company_id, grup_id, tugas_id, peran, nama, nama_asli, mime, ukuran, oleh, oleh_nama)
    values (a.cid, g, null, 'PANDUAN', regexp_replace(asli, bersih, '-', 'g'), asli, left(p->>'mime', 120), (p->>'ukuran')::bigint, a.uid, private.tugas_nama(a.uid)) returning * into f;
  else
    t := private.tugas_kerja((p->>'tugas_id')::uuid);
    if (select count(*) from public.tugas_file where tugas_id = t.id and status in ('AKTIF','ULANG')) >= 2500 then raise exception 'Maksimal 2.500 file per tugas.'; end if;
    k := nullif(trim(p->>'sku'), '');
    if nullif(p->>'ganti', '') is not null then
      select * into gt from public.tugas_file where id = (p->>'ganti')::uuid and tugas_id = t.id and status = 'ULANG';
      if gt.id is null then raise exception 'File yang diganti tidak ditemukan.'; end if;
      k := gt.sku; u := gt.urut; rv := gt.revisi + 1;
    else
      if k is not null and t.per_sku then
        if not exists (select 1 from public.tugas_sku where tugas_id = t.id and kode = k) then raise exception 'SKU % belum ada di daftar tugas ini. Muat ulang halaman.', k; end if;
        if private.tugas_sku_kunci(t.id, k, t.foto_min) = 'CEK' then raise exception 'SKU % sedang diperiksa.', k; end if;
        if private.tugas_sku_kunci(t.id, k, t.foto_min) = 'SETUJU' then raise exception 'SKU % sudah disetujui.', k; end if;
      elsif k is not null and not exists (select 1 from public.kat_sku where company_id = a.cid and kode = k) then raise exception 'SKU % tidak ada di Katalog.', k; end if;
      select coalesce(max(urut), 0) + 1 into u from public.tugas_file where tugas_id = t.id and peran = 'HASIL' and bentuk = 'FILE' and sku is not distinct from k;
    end if;
    dasar := case when k is not null then k else left(t.judul, 70) || '_' || t.penerima_nama || '_' || to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD') end;
    insert into public.tugas_file(company_id, grup_id, tugas_id, peran, nama, nama_asli, mime, ukuran, sku, urut, revisi, ganti, oleh, oleh_nama)
    values (a.cid, t.grup_id, t.id, 'HASIL', trim(regexp_replace(dasar, bersih, '-', 'g')) || '_' || lpad(u::text, greatest(2, length(u::text)), '0') || case when rv > 1 then '_rev' || rv else '' end || coalesce('.' || ext, ''),
      asli, left(p->>'mime', 120), (p->>'ukuran')::bigint, k, u, rv, gt.id, a.uid, private.tugas_nama(a.uid)) returning * into f;
  end if;
  return jsonb_build_object('id', f.id, 'nama', f.nama, 'company_id', a.cid);
end $$;

create or replace function public.tugas_kirim(p_id uuid, p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; ds text; nf int; nt int; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), ''); siapa uuid;
begin
  t := private.tugas_kerja(p_id);
  select coalesce((select drive_status from public.tugas_pengaturan where company_id = t.company_id), 'belum') into ds;
  if t.per_sku then
    perform private.tugas_hitung(t.id); select * into t from public.tugas where id = t.id;
    if exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then
      raise exception 'Masih ada % file yang harus diulang.', (select count(*) from public.tugas_file where tugas_id = t.id and status = 'ULANG'); end if;
    select count(*) into nf from public.tugas_sku where tugas_id = t.id;
    if nf = 0 then raise exception 'Tambahkan SKU dan fotonya dulu.'; end if;
    if t.progres < nf then raise exception '% SKU belum lengkap fotonya (minimal % per SKU).', nf - t.progres, t.foto_min; end if;
    if t.progres < t.target then raise exception 'Baru % dari % SKU. Tambahkan SKU berikutnya, atau minta pembuat tugas mengubah targetnya.', t.progres, t.target; end if;
  end if;
  if t.target is not null and t.progres < t.target then raise exception 'Progres baru % dari %. Lengkapi dulu, atau minta pembuat tugas mengubah targetnya.', t.progres, t.target; end if;
  if exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then
    raise exception 'Masih ada % file yang harus diulang.', (select count(*) from public.tugas_file where tugas_id = t.id and status = 'ULANG'); end if;
  select count(*) filter (where bentuk = 'FILE'), count(*) filter (where bentuk = 'TAUTAN') into nf, nt from public.tugas_file where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF';
  if 'FILE' = any(t.bukti) and nf = 0 then
    if ds = 'aktif' then raise exception 'Lampirkan foto atau file hasilnya dulu.';
    elsif nt = 0 then raise exception 'Google Drive belum dihubungkan. Untuk sementara, tempel tautan hasilnya.'; end if;
  end if;
  if 'TAUTAN' = any(t.bukti) and nt = 0 then raise exception 'Tempel tautan hasilnya dulu.'; end if;
  if 'CATATAN' = any(t.bukti) and c is null then raise exception 'Isi catatan hasilnya dulu.'; end if;
  update public.tugas_file set nilai = 'KIRIM' where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and nilai is null;
  update public.tugas set status = 'PERIKSA', cek_sejak = null, catatan = c, dikirim = now(), pertama_dikirim = coalesce(pertama_dikirim, now()), ingat = ingat - 'CEK', diubah = now() where id = t.id returning * into t;
  perform private.tugas_catat(t, auth.uid(), 'Mengirim hasil', c);
  siapa := private.tugas_pemeriksa(t);
  if siapa <> t.penerima then perform private.tugas_beritahu(t.company_id, siapa, 'PERIKSA', 'Harus Anda periksa: ' || t.judul, t.penerima_nama || ' sudah mengirim hasilnya.', t.id); end if;
end $$;

create or replace function public.tugas_periksa(p_id uuid, p_setuju boolean, p_ulang uuid[], p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), ''); n int := 0;
begin
  a := private.tugas_wajib('periksa');
  select * into t from public.tugas where id = p_id and company_id = a.cid for update;
  if t.id is null or private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa) is not true then raise exception 'Anda tidak bisa menilai tugas ini.' using errcode = '42501'; end if;
  if t.status <> 'PERIKSA' then raise exception 'Tugas ini sudah dinilai atau belum dikirim.'; end if;
  if p_setuju then
    update public.tugas_file set nilai = 'SETUJU' where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF';
    update public.tugas set status = 'SELESAI', selesai = now(), selesai_oleh = a.uid, selesai_nama = private.tugas_nama(a.uid), catatan_revisi = null, diubah = now() where id = t.id returning * into t;
    perform private.tugas_catat(t, a.uid, 'Menyetujui hasil', c);
    if t.penerima <> a.uid then perform private.tugas_beritahu(a.cid, t.penerima, 'INFO', 'Disetujui: ' || t.judul, coalesce(c, 'Hasil Anda sudah disetujui.'), t.id); end if;
  else
    update public.tugas_file set status = 'ULANG', nilai = null where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and id = any(coalesce(p_ulang, '{}'));
    get diagnostics n = row_count;
    if n = 0 and c is null then raise exception 'Tandai file yang harus diulang, atau tulis catatannya.'; end if;
    update public.tugas_file set nilai = case when n > 0 then 'SETUJU' end where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and nilai is distinct from 'SETUJU';
    update public.tugas set status = 'REVISI', revisi = revisi + 1, catatan_revisi = c, diubah = now() where id = t.id returning * into t;
    perform private.tugas_catat(t, a.uid, 'Mengembalikan untuk revisi', concat_ws('. ', case when n > 0 then n || ' file harus diulang' end, c));
    perform private.tugas_beritahu(a.cid, t.penerima, 'REVISI', 'Perlu revisi: ' || t.judul, concat_ws('. ', case when n > 0 then n || ' file harus diulang' end, c), t.id);
  end if;
end $$;

create or replace function private.tugas_ingat() returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tugas; s record; j int; hari text := to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD'); jam int := extract(hour from now() at time zone 'Asia/Jakarta'); r public.tugas_rutin; tgl date := (now() at time zone 'Asia/Jakarta')::date; n1 int := 0; n2 int := 0; n3 int := 0; n4 int := 0; pm uuid; sisa interval; cocok boolean;
begin
  if not pg_try_advisory_xact_lock(822331) then return '{"sibuk":true}'; end if;
  for t in select * from public.tugas where status in ('BARU','JALAN','REVISI') for update skip locked loop
    select coalesce(p.ingat_jam, '{24,3}') ij into s from (select 1) o left join public.tugas_pengaturan p on p.company_id = t.company_id;
    pm := private.tugas_pemeriksa(t); sisa := t.deadline - now();
    if sisa > interval '0' then
      -- hanya pengingat terdekat yang terlewati, dan hanya bila tugas sudah ada sebelum waktunya
      select min(x) into j from unnest(s.ij) x where sisa <= make_interval(hours => x) and not t.ingat ? ('H' || x) and t.dibuat < t.deadline - make_interval(hours => x);
      if j is not null then
        update public.tugas set ingat = ingat || (select jsonb_object_agg('H' || x, now()) from unnest(s.ij) x where x >= j) where id = t.id;
        perform private.tugas_beritahu(t.company_id, t.penerima, 'DEKAT', 'Deadline ' || case when j >= 24 then 'tinggal ' || round(j / 24.0) || ' hari' else 'tinggal ' || j || ' jam' end || ': ' || t.judul,
          private.tugas_wib(t.deadline) || ' WIB' || case when t.target is not null then '. Baru ' || t.progres || ' dari ' || t.target else '' end, t.id);
        n1 := n1 + 1;
      end if;
    elsif not t.ingat ? 'TELAT' or (t.ingat->>'TELAT' <> hari and jam between 8 and 20) then
      update public.tugas set ingat = ingat || jsonb_build_object('TELAT', hari) where id = t.id;
      perform private.tugas_beritahu(t.company_id, t.penerima, 'TELAT', 'Terlambat: ' || t.judul, 'Deadline-nya ' || private.tugas_wib(t.deadline) || ' WIB. Selesaikan atau kabari atasan.', t.id);
      if pm <> t.penerima then perform private.tugas_beritahu(t.company_id, pm, 'TELAT', t.penerima_nama || ' terlambat: ' || t.judul, 'Deadline-nya ' || private.tugas_wib(t.deadline) || ' WIB' || case when t.target is not null then '. Baru ' || t.progres || ' dari ' || t.target else '' end, t.id); end if;
      n2 := n2 + 1;
    end if;
  end loop;
  for t in select x.* from public.tugas x where case when x.status = 'PERIKSA' then x.dikirim when x.status in ('BARU','JALAN','REVISI') then x.cek_sejak end < now() - make_interval(hours => coalesce((select p.periksa_jam from public.tugas_pengaturan p where p.company_id = x.company_id), 24)) for update skip locked loop
    if not t.ingat ? 'CEK' or (t.ingat->>'CEK' <> hari and jam between 8 and 20) then
      update public.tugas set ingat = ingat || jsonb_build_object('CEK', hari) where id = t.id;
      perform private.tugas_beritahu(t.company_id, private.tugas_pemeriksa(t), 'PERIKSA', 'Belum diperiksa: ' || t.judul, t.penerima_nama || ' mengirim hasilnya ' || private.tugas_wib(case when t.status = 'PERIKSA' then t.dikirim else t.cek_sejak end) || ' WIB.', t.id);
      n3 := n3 + 1;
    end if;
  end loop;
  if jam >= 6 then
    for r in select * from public.tugas_rutin where aktif and terakhir is distinct from tgl for update skip locked loop
      cocok := r.ulang = 'HARIAN' or (r.ulang = 'MINGGUAN' and extract(isodow from tgl)::int = any(r.hari))
        or (r.ulang = 'BULANAN' and extract(day from tgl)::int = least(r.hari[1], extract(day from (date_trunc('month', tgl) + interval '1 month - 1 day'))::int));
      if cocok then
        begin
          perform private.tugas_buat_dari(r.company_id, r.isi, ((tgl + r.tenggat_hari) + r.tenggat_jam) at time zone 'Asia/Jakarta', r.dibuat_oleh, r.id); n4 := n4 + 1;
        exception when others then
          perform private.tugas_beritahu(r.company_id, r.dibuat_oleh, 'INFO', 'Tugas rutin gagal dibuat: ' || coalesce(r.isi->>'judul', ''), sqlerrm, null);
        end;
      end if;
      update public.tugas_rutin set terakhir = tgl where id = r.id;
    end loop;
  end if;
  delete from public.tugas_notif where waktu < now() - interval '90 days' and dibaca is not null;
  return jsonb_build_object('dekat', n1, 'telat', n2, 'belum_diperiksa', n3, 'rutin', n4);
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'public' and p.proname like 'tugas\_%') or (n.nspname = 'private' and p.proname like 'tugas\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' and r.proname <> 'tugas_svc' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
grant execute on function public.tugas_svc(text, jsonb) to service_role;
