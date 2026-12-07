-- Stock Opname: hapus sesi yang masih Draf (07/12/2026, permintaan pemilik).
-- Hanya status DRAF. Sesi yang sudah dikunci / menghitung tidak bisa dihapus (pakai Batalkan).
-- Pemilik & admin boleh menghapus draf siapa saja; karyawan hanya draf buatannya sendiri.
create or replace function public.so_hapus_draf(p_sesi uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare a text; s public.so_sesi;
begin
  a := private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  select * into s from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update;
  if s.id is null then return; end if;
  if s.status <> 'DRAF' then
    raise exception 'Hanya sesi Draf yang bisa dihapus. Sesi yang sudah mulai tidak bisa dihapus, pakai Batalkan.';
  end if;
  if a = 'KARYAWAN' and s.dibuat_oleh is distinct from auth.uid() then
    raise exception 'Draf ini hanya bisa dihapus oleh pembuatnya atau admin.' using errcode = '42501';
  end if;
  perform private.so_catat(p_sesi, 'Hapus sesi draf ' || s.nomor);
  delete from public.so_sesi where id = p_sesi;
end $$;
revoke all on function public.so_hapus_draf(uuid) from public;
grant execute on function public.so_hapus_draf(uuid) to authenticated;
