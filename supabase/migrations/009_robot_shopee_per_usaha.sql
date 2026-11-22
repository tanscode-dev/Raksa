-- 009 Robot Shopee plug and play: tiap usaha BM menghubungkan sub akun Shopee-nya sendiri.
-- Password sub akun disimpan terenkripsi di Supabase Vault; tidak pernah dikembalikan ke aplikasi.
create table if not exists public.shopee_robot_akun (
  company_id uuid primary key references public.companies(id) on delete cascade,
  username text not null,
  secret_id uuid not null,
  aktif boolean not null default true,
  dibuat timestamptz not null default now(),
  diubah timestamptz not null default now(),
  oleh text
);
alter table public.shopee_robot_akun enable row level security;
revoke all on public.shopee_robot_akun from anon, authenticated;
-- tanpa policy: hanya bisa diakses lewat fungsi di bawah

create or replace function private.shopee_pemilik(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.has_role(c, array['owner']::public.app_role[]), false) $$;

create or replace function public.shopee_akun_info(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.shopee_robot_akun;
begin
  if not private.shopee_boleh(p_company, false) then raise exception 'Tidak punya akses' using errcode = '42501'; end if;
  select * into a from public.shopee_robot_akun where company_id = p_company;
  return jsonb_build_object('terhubung', a.company_id is not null, 'username', a.username, 'aktif', coalesce(a.aktif, false),
    'diubah', a.diubah, 'oleh', a.oleh, 'boleh_atur', private.shopee_pemilik(p_company));
end $$;

create or replace function public.shopee_akun_simpan(p_company uuid, p_user text, p_sandi text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.shopee_robot_akun; u text := btrim(coalesce(p_user, '')); s text := coalesce(p_sandi, ''); nm text; sid uuid;
begin
  if not private.shopee_pemilik(p_company) then raise exception 'Hanya pemilik usaha yang bisa menghubungkan akun Shopee' using errcode = '42501'; end if;
  if private.usaha_demo(p_company) then raise exception 'Akun demo tidak bisa dihubungkan ke Shopee'; end if;
  if u !~ '^[^:\s]+:[^:\s]+$' or length(u) > 80 then raise exception 'Username sub akun harus berformat NamaUtama:namasub (contoh TokoSaya:robot)'; end if;
  if length(s) > 200 then raise exception 'Password terlalu panjang'; end if;
  select coalesce(nullif(full_name,''), email) into nm from public.profiles where user_id = auth.uid();
  select * into a from public.shopee_robot_akun where company_id = p_company;
  if a.company_id is null then
    if length(s) < 4 then raise exception 'Password sub akun wajib diisi'; end if;
    sid := vault.create_secret(s, 'shopee_sub_' || p_company::text, 'Password sub akun Shopee (Robot Shopee)');
    insert into public.shopee_robot_akun(company_id, username, secret_id, oleh) values (p_company, u, sid, nm);
  else
    if length(s) > 0 then
      if length(s) < 4 then raise exception 'Password terlalu pendek'; end if;
      perform vault.update_secret(a.secret_id, s);
    end if;
    update public.shopee_robot_akun set username = u, aktif = true, diubah = now(), oleh = nm where company_id = p_company;
  end if;
  return public.shopee_akun_info(p_company);
end $$;

create or replace function public.shopee_akun_atur(p_company uuid, p_aktif boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.shopee_pemilik(p_company) then raise exception 'Hanya pemilik usaha' using errcode = '42501'; end if;
  update public.shopee_robot_akun set aktif = coalesce(p_aktif, false), diubah = now() where company_id = p_company;
  return public.shopee_akun_info(p_company);
end $$;

create or replace function public.shopee_akun_putus(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not private.shopee_pemilik(p_company) then raise exception 'Hanya pemilik usaha' using errcode = '42501'; end if;
  delete from public.shopee_robot_akun where company_id = p_company returning secret_id into sid;
  if sid is not null then delete from vault.secrets where id = sid; end if;
  return public.shopee_akun_info(p_company);
end $$;

-- hanya untuk mesin robot (service_role), dan hanya selama catatan robot itu sedang berjalan
create or replace function public.shopee_robot_kredensial(p_run uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.shopee_robot_run; a public.shopee_robot_akun; s text;
begin
  select * into r from public.shopee_robot_run where id = p_run and status in ('ANTRE','BERJALAN','MENUNGGU_OTP');
  if r.id is null then return null; end if;
  select * into a from public.shopee_robot_akun where company_id = r.company_id and aktif;
  if a.company_id is null then return null; end if;
  select decrypted_secret into s from vault.decrypted_secrets where id = a.secret_id;
  return jsonb_build_object('username', a.username, 'sandi', s);
end $$;

revoke all on function public.shopee_robot_kredensial(uuid) from public, anon, authenticated;
grant execute on function public.shopee_robot_kredensial(uuid) to service_role;
revoke all on function private.shopee_pemilik(uuid) from public, anon;
grant execute on function public.shopee_akun_info(uuid), public.shopee_akun_simpan(uuid,text,text),
  public.shopee_akun_atur(uuid,boolean), public.shopee_akun_putus(uuid) to authenticated;
revoke all on function public.shopee_akun_info(uuid), public.shopee_akun_simpan(uuid,text,text),
  public.shopee_akun_atur(uuid,boolean), public.shopee_akun_putus(uuid) from anon;

-- Jalankan manual: semua usaha yang sudah terhubung (tidak lagi khusus Dunia Gelang)
create or replace function public.shopee_robot_jalankan(p_company uuid, p_dari date, p_sampai date, p_mode text default 'biasa')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; nm text;
begin
  if not private.shopee_boleh(p_company, true) then raise exception 'Tidak punya akses' using errcode = '42501'; end if;
  if not exists (select 1 from public.shopee_robot_akun where company_id = p_company and aktif) then
    raise exception 'Hubungkan akun Shopee dulu (oleh pemilik usaha) di kartu Robot Shopee.';
  end if;
  if p_dari is null or p_sampai is null or p_sampai < p_dari then raise exception 'Rentang tanggal tidak sah'; end if;
  if p_sampai - p_dari > 92 then raise exception 'Rentang maksimal 3 bulan'; end if;
  if coalesce(p_mode, 'biasa') not in ('biasa','eksplor') then raise exception 'Mode tidak dikenal'; end if;
  if exists (select 1 from public.shopee_robot_run where company_id = p_company and status in ('ANTRE','BERJALAN','MENUNGGU_OTP') and dibuat > now() - interval '4 hours') then
    raise exception 'Robot Shopee sedang berjalan. Tunggu sampai selesai.';
  end if;
  select coalesce(nullif(full_name,''), email) into nm from public.profiles where user_id = auth.uid();
  insert into public.shopee_robot_run(company_id, jenis, mode, dari_tgl, sampai_tgl, oleh) values (p_company, 'MANUAL', coalesce(p_mode, 'biasa'), p_dari, p_sampai, nm) returning id into v;
  perform private.shopee_robot_picu(v);
  return v;
end $$;

-- Jadwal: satu catatan per usaha yang terhubung & aktif (mesin robot mengantre satu per satu)
create or replace function private.shopee_robot_jadwal(p_jenis text) returns void
language plpgsql security definer set search_path = '' as $$
declare hari date := (now() at time zone 'Asia/Jakarta')::date; d1 date; d2 date; v uuid; c uuid;
begin
  if p_jenis = 'BULANAN' then
    d1 := (date_trunc('month', hari) - interval '1 month')::date; d2 := (date_trunc('month', hari) - interval '1 day')::date;
  else
    d1 := hari - 14; d2 := hari - 1;
  end if;
  for c in select a.company_id from public.shopee_robot_akun a join public.companies co on co.id = a.company_id
           where a.aktif and not coalesce(co.is_demo, false) order by a.dibuat loop
    continue when exists (select 1 from public.shopee_robot_run where company_id = c and status in ('ANTRE','BERJALAN','MENUNGGU_OTP') and dibuat > now() - interval '4 hours');
    insert into public.shopee_robot_run(company_id, jenis, dari_tgl, sampai_tgl, oleh) values (c, p_jenis, d1, d2, 'Jadwal Business Manager') returning id into v;
    perform private.shopee_robot_picu(v);
  end loop;
end $$;

-- (robot_shopee_akun_info_demo) info juga mengembalikan flag demo
create or replace function public.shopee_akun_info(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.shopee_robot_akun;
begin
  if not private.shopee_boleh(p_company, false) then raise exception 'Tidak punya akses' using errcode = '42501'; end if;
  select * into a from public.shopee_robot_akun where company_id = p_company;
  return jsonb_build_object('terhubung', a.company_id is not null, 'username', a.username, 'aktif', coalesce(a.aktif, false),
    'diubah', a.diubah, 'oleh', a.oleh, 'boleh_atur', private.shopee_pemilik(p_company), 'demo', private.usaha_demo(p_company));
end $$;
