-- Stock Opname & Hitung Cincin diotorisasi lewat Pengguna & Akses (30/11/2026).
-- SO: hak bm.so.hitung (KARYAWAN) / bm.so.atur (ADMIN) / bm.so.setujui (OWNER); pemilik selalu OWNER.
--     Tidak lagi ikut tingkat Raksa. Peran yang ada sekarang dimulai tanpa hak SO (keputusan pemilik).
-- Hitung Cincin: tidak lagi otomatis untuk semua akun Raksa. Supaya kerja gudang tidak terhenti,
--     peran yang sekarang punya akses Raksa diberi bm.hitung.pakai (dan bm.hitung.lihat bila Raksa Penuh).
--     Pemilik bisa mencabutnya di Pengguna & Akses. Tidak ada hak yang dihapus.

create or replace function public.so_akses()
returns text language sql stable security definer set search_path = '' as $$
  select case when public.raksa_usaha_saya() = public.raksa_company() then (
    select case
      when m.role = 'owner' then case when private.jwt_aal2() or private.usaha_demo(m.company_id) then 'OWNER' end
      when 'bm.so.setujui' = any(p.perms) then 'OWNER'
      when 'bm.so.atur' = any(p.perms) then 'ADMIN'
      when 'bm.so.hitung' = any(p.perms) then 'KARYAWAN'
    end
    from public.memberships m
    cross join lateral (select private.member_perms(m.company_id, m.role, m.custom_role_id, m.role_ids) perms) p
    where m.user_id = auth.uid() and m.company_id = public.raksa_company() and m.status = 'active'
    limit 1) end
$$;

create or replace function private.so_wajib(p_peran text[])
returns text language plpgsql stable security definer set search_path = '' as $$
declare a text := public.so_akses();
begin
  if a is null or not (a = any(p_peran)) then
    raise exception 'Tidak punya akses Stock Opname untuk tindakan ini.' using errcode = '42501';
  end if;
  return a;
end $$;

do $$ declare d text; begin
  d := pg_get_functiondef('public.so_robot_status(uuid)'::regprocedure);
  if position('public.akses_robot()' in d) = 0 then raise exception 'pola so_robot_status tidak ditemukan'; end if;
  execute replace(d, 'public.akses_robot()', 'public.so_akses()');
end $$;

drop policy if exists so_sesi_baca on public.so_sesi;
create policy so_sesi_baca on public.so_sesi for select using (company_id = public.raksa_company() and public.so_akses() is not null);
drop policy if exists so_item_baca on public.so_item;
create policy so_item_baca on public.so_item for select using (company_id = public.raksa_company() and public.so_akses() in ('OWNER', 'ADMIN'));
drop policy if exists so_hitung_baca on public.so_hitung;
create policy so_hitung_baca on public.so_hitung for select using (company_id = public.raksa_company() and public.so_akses() in ('OWNER', 'ADMIN'));
drop policy if exists so_robot_baca on public.so_robot;
create policy so_robot_baca on public.so_robot for select using (company_id = public.raksa_company() and public.so_akses() in ('OWNER', 'ADMIN'));
drop policy if exists so_log_baca on public.so_log;
create policy so_log_baca on public.so_log for select using (company_id = public.raksa_company() and public.so_akses() in ('OWNER', 'ADMIN'));

-- Hitung Cincin: pertahankan akses yang ada sekarang (hanya menambah hak).
update public.company_roles r
   set permissions = (select array_agg(distinct x) from unnest(r.permissions || array['bm.hitung.pakai']) x)
 where r.permissions && array['raksa_lihat', 'raksa_input', 'raksa_pengaturan']
   and not ('bm.hitung.pakai' = any(r.permissions));
update public.company_roles r
   set permissions = (select array_agg(distinct x) from unnest(r.permissions || array['bm.hitung.lihat']) x)
 where 'raksa_pengaturan' = any(r.permissions)
   and not ('bm.hitung.lihat' = any(r.permissions));
