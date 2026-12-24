-- Tugas: file dibuka langsung di Google Drive ("siapa saja yang punya tautan", hanya lihat), supaya tidak memakai trafik Supabase (24/12/2026).
alter table public.tugas_file add column publik boolean not null default false;
-- khusus server (service_role): tandai yang sudah dibagikan / ditutup, lalu kembalikan keadaan file
create function public.svc_tugas_publik(p_ids uuid[], p_tandai uuid[] default '{}', p_nilai boolean default true) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  update public.tugas_file set publik = p_nilai where id = any(p_tandai);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'company_id', company_id, 'drive_id', drive_id, 'publik', publik)) from public.tugas_file where id = any(p_ids) and drive_id is not null and status in ('AKTIF','ULANG')), '[]');
end $$;
revoke all on function public.svc_tugas_publik(uuid[], uuid[], boolean) from public, anon, authenticated;
grant execute on function public.svc_tugas_publik(uuid[], uuid[], boolean) to service_role;
