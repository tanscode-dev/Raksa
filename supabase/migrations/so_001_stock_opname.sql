-- Stock Opname (SO) — Business Manager, untuk stok BigSeller usaha Dunia Gelang (raksa_company()).
-- Alur: DRAF → MENGUNCI (robot: ambil stok + nolkan stok Tersedia) → MENGHITUNG → REVIEW
--       → MENGIRIM (robot: masukkan hasil hitung + cek) → SELESAI / PERLU_CEK.   BATAL kapan saja sebelum MENGIRIM
--       (kalau sudah dikunci, robot mengembalikan stok yang dinolkan dulu: MEMBATALKAN → BATAL).
-- Satu SKU (X) = stok rak + stok gudang; pasangan SKU Gudang (GUDANG-X) = stok gudang saja.

create table if not exists public.so_sesi (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  nomor text not null,
  judul text,
  status text not null default 'DRAF' check (status in ('DRAF','MENGUNCI','MENGHITUNG','REVIEW','MENGIRIM','SELESAI','PERLU_CEK','MEMBATALKAN','BATAL')),
  catatan text,
  galat text,
  dibuat timestamptz not null default now(),
  dibuat_oleh uuid, dibuat_nama text,
  dikunci_pada timestamptz,
  paket_beres_oleh text, paket_beres_pada timestamptz,
  disetujui_oleh uuid, disetujui_nama text, disetujui_pada timestamptz,
  selesai_pada timestamptz,
  diubah timestamptz not null default now(),
  unique (company_id, nomor)
);

create table if not exists public.so_item (
  id uuid primary key default gen_random_uuid(),
  sesi_id uuid not null references public.so_sesi(id) on delete cascade,
  company_id uuid not null,
  sku text not null,
  sku_gudang text,
  nama text, rak text, foto text,
  -- foto stok BigSeller saat dikunci (sebelum dinolkan)
  snap_pada timestamptz,
  snap_onhand int, snap_alokasi int, snap_tersedia int, snap_promo int, snap_modal numeric,
  snap_g_onhand int, snap_g_tersedia int, snap_g_modal numeric,
  snap_tunda int default 0, snap_g_tunda int default 0,   -- pergerakan Raksa belum terkirim ke BigSeller saat dikunci
  ada_di_bs boolean, g_ada_di_bs boolean,
  nol_qty int default 0, nol_ok boolean default false, nol_pesan text,
  -- hitungan
  hitung_rak int, hitung_gudang int, hitung_ke int not null default 0,
  hitung_oleh text, hitung_pada timestamptz,
  minta_ulang boolean not null default false, catatan text,
  -- hasil kirim
  kirim_delta int, kirim_g_delta int,
  akhir_tersedia int, akhir_g int, akhir_tunda int, akhir_g_tunda int,
  cek_ok boolean, cek_pesan text,
  unique (sesi_id, sku)
);
create index if not exists so_item_sesi on public.so_item(sesi_id);
create index if not exists so_item_sku on public.so_item(company_id, sku);

create table if not exists public.so_hitung (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.so_item(id) on delete cascade,
  sesi_id uuid not null, company_id uuid not null,
  ke int not null, rak int, gudang int,
  oleh text, user_id uuid, pada timestamptz not null default now()
);
create index if not exists so_hitung_item on public.so_hitung(item_id);

create table if not exists public.so_robot (
  id uuid primary key default gen_random_uuid(),
  sesi_id uuid not null references public.so_sesi(id) on delete cascade,
  company_id uuid not null,
  aksi text not null check (aksi in ('UJI','KUNCI','KIRIM','BATAL')),
  status text not null default 'ANTRE' check (status in ('ANTRE','BERJALAN','BERHASIL','GAGAL')),
  request_id bigint,
  dibuat timestamptz not null default now(), mulai timestamptz, selesai timestamptz,
  oleh text, log_url text, hasil text, log text,
  captcha_img text, captcha_jawab text, captcha_minta timestamptz
);
create index if not exists so_robot_sesi on public.so_robot(sesi_id, dibuat desc);

create table if not exists public.so_log (
  id bigint generated always as identity primary key,
  sesi_id uuid, company_id uuid, oleh text, user_id uuid, aksi text, pada timestamptz not null default now()
);

alter table public.so_sesi enable row level security;
alter table public.so_item enable row level security;
alter table public.so_hitung enable row level security;
alter table public.so_robot enable row level security;
alter table public.so_log enable row level security;

-- Baca langsung: Owner/Admin saja. Karyawan memakai RPC so_daftar_hitung (hitung buta, tanpa angka sistem).
-- Semua perubahan hanya lewat RPC di bawah (tidak ada kebijakan insert/update/delete).
drop policy if exists so_sesi_baca on public.so_sesi;
create policy so_sesi_baca on public.so_sesi for select to authenticated
  using (company_id = public.raksa_company() and public.akses_robot() is not null);
drop policy if exists so_item_baca on public.so_item;
create policy so_item_baca on public.so_item for select to authenticated
  using (company_id = public.raksa_company() and public.akses_robot() in ('OWNER','ADMIN'));
drop policy if exists so_hitung_baca on public.so_hitung;
create policy so_hitung_baca on public.so_hitung for select to authenticated
  using (company_id = public.raksa_company() and public.akses_robot() in ('OWNER','ADMIN'));
drop policy if exists so_robot_baca on public.so_robot;
create policy so_robot_baca on public.so_robot for select to authenticated
  using (company_id = public.raksa_company() and public.akses_robot() in ('OWNER','ADMIN'));
drop policy if exists so_log_baca on public.so_log;
create policy so_log_baca on public.so_log for select to authenticated
  using (company_id = public.raksa_company() and public.akses_robot() in ('OWNER','ADMIN'));
grant select on public.so_sesi, public.so_item, public.so_hitung, public.so_robot, public.so_log to authenticated;

-- ------------------------------------------------------------------ bantuan
create or replace function private.so_nama() returns text language sql stable security definer set search_path to '' as $$
  select coalesce(nullif(full_name,''), email) from public.profiles where user_id = auth.uid() $$;

create or replace function private.so_wajib(p_peran text[]) returns text language plpgsql stable security definer set search_path to '' as $$
declare a text := public.akses_robot();
begin
  if a is null or not (a = any(p_peran)) then
    raise exception 'Tidak punya akses untuk tindakan ini.' using errcode = '42501';
  end if;
  return a;
end $$;

create or replace function private.so_catat(p_sesi uuid, p_aksi text) returns void language sql security definer set search_path to '' as $$
  insert into public.so_log(sesi_id, company_id, oleh, user_id, aksi) values (p_sesi, public.raksa_company(), private.so_nama(), auth.uid(), p_aksi) $$;

-- Pergerakan Raksa yang belum masuk BigSeller (net, + tambah / − kurang) untuk satu SKU.
create or replace function private.so_tunda(p_sku text) returns int language sql stable security definer set search_path to '' as $$
  select coalesce(sum(case when data->>'arah' = 'TAMBAH' then 1 else -1 end * (data->>'qty')::int), 0)::int
    from public.dokumen
   where company_id = public.raksa_company() and koleksi = 'movements' and not dihapus
     and data->>'sku' = p_sku and data->>'status' in ('SIAP_IMPOR','DIKIRIM_ROBOT','GAGAL_BIGSELLER') $$;

-- Picu workflow robot-so.yml (repo Raksa) lewat GitHub, token di Vault (sama dengan jadwal Robot 1/2).
create or replace function private.so_picu(p_sesi uuid, p_aksi text) returns uuid language plpgsql security definer set search_path to '' as $$
declare t text := private.robot_github_token(); rid bigint; v uuid;
begin
  if exists (select 1 from public.so_robot where status in ('ANTRE','BERJALAN') and dibuat > now() - interval '45 minutes') then
    raise exception 'Robot SO sedang berjalan untuk sesi lain/sesi ini. Tunggu sampai selesai.';
  end if;
  if t is null then raise exception 'Token GitHub belum dipasang di Business Manager.'; end if;
  insert into public.so_robot(sesi_id, company_id, aksi, oleh) values (p_sesi, public.raksa_company(), p_aksi, private.so_nama()) returning id into v;
  select net.http_post(
    url := 'https://api.github.com/repos/tanscode-dev/Raksa/actions/workflows/robot-so.yml/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('run_id', v::text)),
    headers := jsonb_build_object('Authorization', 'Bearer ' || t, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'business-manager-so', 'Content-Type', 'application/json'),
    timeout_milliseconds := 20000) into rid;
  update public.so_robot set request_id = rid where id = v;
  return v;
end $$;

-- ------------------------------------------------------------------ RPC: sesi
create or replace function public.so_buat(p_judul text) returns uuid language plpgsql security definer set search_path to '' as $$
declare v uuid; c uuid := public.raksa_company(); hari text := to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD'); n int;
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  select count(*) + 1 into n from public.so_sesi where company_id = c and nomor like 'SO-' || hari || '-%';
  insert into public.so_sesi(company_id, nomor, judul, dibuat_oleh, dibuat_nama)
  values (c, 'SO-' || hari || '-' || lpad(n::text, 2, '0'), nullif(trim(p_judul), ''), auth.uid(), private.so_nama()) returning id into v;
  perform private.so_catat(v, 'Buat sesi');
  return v;
end $$;

-- Tambah SKU ke sesi DRAF. Pasangan SKU Gudang diambil dari Katalog (jenis gudang_besar), cadangan "GUDANG-<SKU>".
-- Kalau yang dimasukkan SKU Gudang, otomatis diganti SKU utamanya. Mengembalikan ringkasan.
create or replace function public.so_tambah_sku(p_sesi uuid, p_sku text[]) returns jsonb language plpgsql security definer set search_path to '' as $$
declare c uuid := public.raksa_company(); s text; x text; g text; k public.kat_sku; masuk int := 0; lewat text[] := '{}'; dobel text[] := '{}'; st text;
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  select status into st from public.so_sesi where id = p_sesi and company_id = c;
  if st is distinct from 'DRAF' then raise exception 'SKU hanya bisa ditambah saat sesi masih Draf.'; end if;
  foreach s in array p_sku loop
    s := upper(trim(s));
    continue when s is null or s = '';
    x := s; g := null; k := null;
    -- yang diketik SKU Gudang → pakai SKU utamanya
    select * into k from public.kat_sku where company_id = c and kode = s limit 1;
    if k.jenis = 'gudang_besar' and k.untuk_id is not null then
      select kode into x from public.kat_sku where id = k.untuk_id;
    elsif s like 'GUDANG-%' and exists (select 1 from public.kat_sku where company_id = c and kode = substr(s, 8)) then
      x := substr(s, 8);
    end if;
    select kode into g from public.kat_sku where company_id = c and jenis = 'gudang_besar'
      and untuk_id = (select id from public.kat_sku where company_id = c and kode = x limit 1) limit 1;
    if g is null and exists (select 1 from public.kat_sku where company_id = c and kode = 'GUDANG-' || x) then g := 'GUDANG-' || x; end if;
    if exists (select 1 from public.so_item i join public.so_sesi ss on ss.id = i.sesi_id
               where i.company_id = c and i.sku = x and ss.id <> p_sesi and ss.status not in ('SELESAI','BATAL','PERLU_CEK')) then
      dobel := dobel || x; continue;
    end if;
    if exists (select 1 from public.so_item where sesi_id = p_sesi and sku = x) then lewat := lewat || x; continue; end if;
    insert into public.so_item(sesi_id, company_id, sku, sku_gudang, nama, rak, foto)
    select p_sesi, c, x, g, kk.nama, kk.rak, kk.foto from (select 1) d left join public.kat_sku kk on kk.company_id = c and kk.kode = x;
    masuk := masuk + 1;
  end loop;
  update public.so_sesi set diubah = now() where id = p_sesi;
  if masuk > 0 then perform private.so_catat(p_sesi, 'Tambah ' || masuk || ' SKU'); end if;
  return jsonb_build_object('masuk', masuk, 'sudah_ada', to_jsonb(lewat), 'di_sesi_lain', to_jsonb(dobel));
end $$;

create or replace function public.so_hapus_item(p_item uuid) returns void language plpgsql security definer set search_path to '' as $$
declare i public.so_item;
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  select * into i from public.so_item where id = p_item and company_id = public.raksa_company();
  if i.id is null then return; end if;
  -- Draf: bebas. Saat menghitung: hanya SKU yang tidak pernah terkunci (mis. tidak ada di BigSeller / kombinasi).
  if not ((select status from public.so_sesi where id = i.sesi_id) = 'DRAF'
          or ((select status from public.so_sesi where id = i.sesi_id) = 'MENGHITUNG' and not i.nol_ok and coalesce(i.nol_qty, 0) = 0)) then
    raise exception 'SKU ini tidak bisa dihapus lagi dari sesi.';
  end if;
  delete from public.so_item where id = p_item;
  perform private.so_catat(i.sesi_id, 'Hapus SKU ' || i.sku);
end $$;

-- Mulai kunci: robot mengambil stok BigSeller lalu menolkan stok Tersedia SKU utama.
create or replace function public.so_kunci(p_sesi uuid) returns uuid language plpgsql security definer set search_path to '' as $$
declare st text; masalah text;
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  select status into st from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update;
  if st not in ('DRAF','MENGHITUNG') then raise exception 'Sesi tidak bisa dikunci pada status %', st; end if;
  if not exists (select 1 from public.so_item where sesi_id = p_sesi and not nol_ok) then raise exception 'Tidak ada SKU yang perlu dikunci.'; end if;
  -- pergerakan Raksa yang ditahan / belum pasti harus diselesaikan dulu (kalau tidak, stok akhir bisa dobel)
  select string_agg(distinct d.data->>'sku', ', ') into masalah
    from public.dokumen d join public.so_item i on i.sesi_id = p_sesi and d.data->>'sku' in (i.sku, i.sku_gudang)
   where d.company_id = public.raksa_company() and d.koleksi = 'movements' and not d.dihapus and d.data->>'status' in ('DIKIRIM_ROBOT','GAGAL_BIGSELLER');
  if masalah is not null then
    raise exception 'Ada pergerakan Raksa yang ditahan/belum pasti untuk: %. Selesaikan dulu di Raksa (kirim ulang atau batalkan).', masalah;
  end if;
  update public.so_sesi set status = 'MENGUNCI', galat = null, diubah = now() where id = p_sesi;
  perform private.so_catat(p_sesi, 'Mulai kunci stok');
  return private.so_picu(p_sesi, 'KUNCI');
end $$;

create or replace function public.so_paket_beres(p_sesi uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  update public.so_sesi set paket_beres_oleh = private.so_nama(), paket_beres_pada = now(), diubah = now()
   where id = p_sesi and company_id = public.raksa_company() and status = 'MENGHITUNG';
  perform private.so_catat(p_sesi, 'Semua paket teralokasi sudah diambil dari rak');
end $$;

-- Daftar hitung (buta): tanpa angka sistem & tanpa hitungan sebelumnya.
create or replace function public.so_daftar_hitung(p_sesi uuid)
returns table(id uuid, sku text, sku_gudang text, nama text, rak text, foto text, sudah boolean, minta_ulang boolean, hitung_ke int, rak_saya int, gudang_saya int)
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  return query
  select i.id, i.sku, i.sku_gudang, i.nama, i.rak, i.foto, (i.hitung_ke > 0 and not i.minta_ulang), i.minta_ulang, i.hitung_ke,
         case when i.minta_ulang then null else i.hitung_rak end, case when i.minta_ulang then null else i.hitung_gudang end
    from public.so_item i join public.so_sesi s on s.id = i.sesi_id
   where i.sesi_id = p_sesi and i.company_id = public.raksa_company() and s.status = 'MENGHITUNG' and i.nol_ok
   order by i.rak nulls last, i.sku;
end $$;

create or replace function public.so_input(p_item uuid, p_rak int, p_gudang int) returns void language plpgsql security definer set search_path to '' as $$
declare i public.so_item; nm text := private.so_nama();
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  select * into i from public.so_item where id = p_item and company_id = public.raksa_company() for update;
  if i.id is null then raise exception 'SKU tidak ditemukan.'; end if;
  if (select status from public.so_sesi where id = i.sesi_id) <> 'MENGHITUNG' then raise exception 'Sesi tidak sedang dihitung.'; end if;
  if not i.nol_ok then raise exception 'SKU % belum terkunci.', i.sku; end if;
  if p_rak is null or p_rak < 0 or coalesce(p_gudang, 0) < 0 then raise exception 'Jumlah tidak boleh kosong atau minus.'; end if;
  if i.sku_gudang is null then p_gudang := 0; elsif p_gudang is null then raise exception 'Isi juga jumlah di gudang (boleh 0).'; end if;
  -- baris yang sudah dihitung & tidak diminta ulang boleh dikoreksi oleh orang yang sama (hitungan yang sama, bukan hitungan baru)
  if i.hitung_ke > 0 and not i.minta_ulang then
    update public.so_item set hitung_rak = p_rak, hitung_gudang = p_gudang, hitung_oleh = nm, hitung_pada = now() where id = p_item;
    update public.so_hitung set rak = p_rak, gudang = p_gudang, oleh = nm, user_id = auth.uid(), pada = now()
     where id = (select max(id) from public.so_hitung where item_id = p_item);
  else
    update public.so_item set hitung_rak = p_rak, hitung_gudang = p_gudang, hitung_ke = i.hitung_ke + 1, minta_ulang = false,
      hitung_oleh = nm, hitung_pada = now() where id = p_item;
    insert into public.so_hitung(item_id, sesi_id, company_id, ke, rak, gudang, oleh, user_id)
    values (p_item, i.sesi_id, i.company_id, i.hitung_ke + 1, p_rak, p_gudang, nm, auth.uid());
  end if;
  update public.so_sesi set diubah = now() where id = i.sesi_id;
end $$;

create or replace function public.so_selesai_hitung(p_sesi uuid) returns void language plpgsql security definer set search_path to '' as $$
declare sisa int;
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company()) <> 'MENGHITUNG' then raise exception 'Sesi tidak sedang dihitung.'; end if;
  if exists (select 1 from public.so_item where sesi_id = p_sesi and not nol_ok) then raise exception 'Masih ada SKU yang belum terkunci. Jalankan kunci lagi atau hapus dari sesi (batalkan sesi).'; end if;
  select count(*) into sisa from public.so_item where sesi_id = p_sesi and (hitung_ke = 0 or minta_ulang);
  if sisa > 0 then raise exception 'Masih ada % SKU yang belum dihitung.', sisa; end if;
  update public.so_sesi set status = 'REVIEW', diubah = now() where id = p_sesi;
  perform private.so_catat(p_sesi, 'Selesai hitung, masuk review');
end $$;

-- Review: angka sistem vs hitungan (Owner/Admin).
create or replace function public.so_review(p_sesi uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', i.id, 'sku', i.sku, 'sku_gudang', i.sku_gudang, 'nama', i.nama, 'rak', i.rak, 'foto', i.foto,
    'snap_onhand', i.snap_onhand, 'snap_alokasi', i.snap_alokasi, 'snap_tersedia', i.snap_tersedia, 'snap_promo', i.snap_promo,
    'snap_tunda', i.snap_tunda, 'snap_g', i.snap_g_tersedia, 'snap_g_tunda', i.snap_g_tunda, 'modal', i.snap_modal, 'g_modal', i.snap_g_modal,
    'nol_qty', i.nol_qty, 'nol_ok', i.nol_ok, 'nol_pesan', i.nol_pesan, 'ada_di_bs', i.ada_di_bs, 'g_ada_di_bs', i.g_ada_di_bs,
    'hitung_rak', i.hitung_rak, 'hitung_gudang', i.hitung_gudang, 'hitung_ke', i.hitung_ke, 'hitung_oleh', i.hitung_oleh, 'hitung_pada', i.hitung_pada,
    'minta_ulang', i.minta_ulang, 'catatan', i.catatan,
    'tunda_kini', private.so_tunda(i.sku), 'g_tunda_kini', case when i.sku_gudang is null then 0 else private.so_tunda(i.sku_gudang) end,
    'riwayat', (select jsonb_agg(jsonb_build_object('ke', h.ke, 'rak', h.rak, 'gudang', h.gudang, 'oleh', h.oleh, 'pada', h.pada) order by h.ke) from public.so_hitung h where h.item_id = i.id),
    'kirim_delta', i.kirim_delta, 'kirim_g_delta', i.kirim_g_delta, 'akhir_tersedia', i.akhir_tersedia, 'akhir_g', i.akhir_g,
    'akhir_tunda', i.akhir_tunda, 'akhir_g_tunda', i.akhir_g_tunda, 'cek_ok', i.cek_ok, 'cek_pesan', i.cek_pesan
  ) order by i.rak nulls last, i.sku) from public.so_item i where i.sesi_id = p_sesi and i.company_id = public.raksa_company()), '[]'::jsonb);
end $$;

create or replace function public.so_hitung_ulang(p_sesi uuid, p_item uuid[], p_catatan text default null) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company()) not in ('REVIEW','MENGHITUNG') then raise exception 'Hitung ulang hanya saat review/hitung.'; end if;
  update public.so_item set minta_ulang = true, catatan = coalesce(nullif(trim(p_catatan), ''), catatan) where sesi_id = p_sesi and id = any(p_item);
  update public.so_sesi set status = 'MENGHITUNG', diubah = now() where id = p_sesi;
  perform private.so_catat(p_sesi, 'Minta hitung ulang ' || coalesce(array_length(p_item, 1), 0) || ' SKU');
end $$;

-- Otorisasi (Owner): robot memasukkan hasil hitung ke BigSeller lalu mengecek.
create or replace function public.so_setujui(p_sesi uuid) returns uuid language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER']);
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update) <> 'REVIEW' then raise exception 'Sesi belum siap diotorisasi.'; end if;
  update public.so_sesi set status = 'MENGIRIM', disetujui_oleh = auth.uid(), disetujui_nama = private.so_nama(), disetujui_pada = now(), galat = null, diubah = now() where id = p_sesi;
  perform private.so_catat(p_sesi, 'Otorisasi & kirim ke BigSeller');
  return private.so_picu(p_sesi, 'KIRIM');
end $$;

-- Ulangi kirim/cek bila sebelumnya gagal atau ada yang tidak cocok (Owner).
create or replace function public.so_kirim_ulang(p_sesi uuid) returns uuid language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER']);
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update) not in ('PERLU_CEK') then raise exception 'Hanya sesi Perlu cek yang bisa dikirim ulang.'; end if;
  update public.so_sesi set status = 'MENGIRIM', galat = null, diubah = now() where id = p_sesi;
  perform private.so_catat(p_sesi, 'Kirim ulang / cek ulang ke BigSeller');
  return private.so_picu(p_sesi, 'KIRIM');
end $$;

create or replace function public.so_batal(p_sesi uuid) returns uuid language plpgsql security definer set search_path to '' as $$
declare st text;
begin
  perform private.so_wajib(array['OWNER']);
  select status into st from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update;
  if st not in ('DRAF','MENGHITUNG','REVIEW') then raise exception 'Sesi tidak bisa dibatalkan pada status %', st; end if;
  if exists (select 1 from public.so_item where sesi_id = p_sesi and nol_qty > 0) then
    update public.so_sesi set status = 'MEMBATALKAN', diubah = now() where id = p_sesi;
    perform private.so_catat(p_sesi, 'Batalkan sesi (robot mengembalikan stok yang dinolkan)');
    return private.so_picu(p_sesi, 'BATAL');
  end if;
  update public.so_sesi set status = 'BATAL', selesai_pada = now(), diubah = now() where id = p_sesi;
  perform private.so_catat(p_sesi, 'Batalkan sesi');
  return null;
end $$;

-- Uji robot (baca stok saja, tidak mengubah BigSeller).
create or replace function public.so_uji(p_sesi uuid) returns uuid language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company()) <> 'DRAF' then raise exception 'Uji hanya untuk sesi Draf.'; end if;
  perform private.so_catat(p_sesi, 'Uji robot (baca stok)');
  return private.so_picu(p_sesi, 'UJI');
end $$;

-- Status robot terakhir sebuah sesi (+ cek panggilan GitHub yang gagal).
create or replace function public.so_robot_status(p_sesi uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.so_robot; kode int; isi text; galat text;
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  select * into r from public.so_robot where sesi_id = p_sesi and company_id = public.raksa_company() order by dibuat desc limit 1;
  if r.id is null then return null; end if;
  if r.status = 'ANTRE' and r.request_id is not null and r.dibuat < now() - interval '20 seconds' then
    select h.status_code, left(h.content, 300), h.error_msg into kode, isi, galat from net._http_response h where h.id = r.request_id;
    if (kode is not null and kode <> 204) or galat is not null or r.dibuat < now() - interval '10 minutes' then
      update public.so_robot set status = 'GAGAL', selesai = now(),
        hasil = case when kode is null and galat is null then 'Robot tidak mulai dalam 10 menit.' else 'GitHub menolak memanggil robot (' || coalesce(kode::text, galat) || '). ' || coalesce(isi, '') end
       where id = r.id returning * into r;
      update public.so_sesi set status = case r.aksi when 'KUNCI' then (case when exists (select 1 from public.so_item where sesi_id = p_sesi and nol_ok) then 'MENGHITUNG' else 'DRAF' end)
                                                  when 'KIRIM' then 'PERLU_CEK' when 'BATAL' then 'MENGHITUNG' else status end,
             galat = r.hasil, diubah = now()
       where id = p_sesi and status in ('MENGUNCI','MENGIRIM','MEMBATALKAN');
    end if;
  end if;
  return jsonb_build_object('id', r.id, 'aksi', r.aksi, 'status', r.status, 'dibuat', r.dibuat, 'mulai', r.mulai, 'selesai', r.selesai,
    'hasil', r.hasil, 'log', right(coalesce(r.log, ''), 4000), 'log_url', r.log_url,
    'captcha', case when public.akses_robot() in ('OWNER','ADMIN') then r.captcha_img end);
end $$;

create or replace function public.so_captcha(p_robot uuid, p_kode text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  update public.so_robot set captcha_jawab = left(trim(p_kode), 12) where id = p_robot and company_id = public.raksa_company() and captcha_img is not null;
end $$;

create or replace function public.so_akses() returns text language sql stable security definer set search_path to '' as $$
  select public.akses_robot() $$;

create or replace function public.so_judul(p_sesi uuid, p_judul text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  update public.so_sesi set judul = nullif(trim(p_judul), ''), diubah = now()
   where id = p_sesi and company_id = public.raksa_company() and status not in ('SELESAI','BATAL');
end $$;

do $$ declare f text; begin
  foreach f in array array['so_buat(text)','so_tambah_sku(uuid,text[])','so_hapus_item(uuid)','so_kunci(uuid)','so_paket_beres(uuid)',
    'so_daftar_hitung(uuid)','so_input(uuid,int,int)','so_selesai_hitung(uuid)','so_review(uuid)','so_hitung_ulang(uuid,uuid[],text)',
    'so_setujui(uuid)','so_kirim_ulang(uuid)','so_batal(uuid)','so_uji(uuid)','so_robot_status(uuid)','so_captcha(uuid,text)','so_akses()','so_judul(uuid,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['so_nama()','so_wajib(text[])','so_catat(uuid,text)','so_tunda(text)','so_picu(uuid,text)'] loop
    execute format('revoke all on function private.%s from public, anon, authenticated', f);
  end loop;
end $$;
