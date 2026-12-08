-- =====================================================================
-- Inventario de venta · esquema y seguridad para Supabase
-- Ejecutar UNA vez en: Supabase › SQL Editor › New query › pegar › Run
-- Se puede volver a ejecutar sin perder datos (es idempotente).
-- =====================================================================

-- ---------- 1. Lista de acceso: solo estos emails pueden usar la app ----------
create table if not exists public.acceso (
  email   text primary key check (email = lower(email) and position('@' in email) > 1),
  admin   boolean not null default false,
  creado  timestamptz not null default now()
);
alter table public.acceso enable row level security;

create or replace function public.mi_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.es_autorizado() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.acceso a where a.email = public.mi_email())
$$;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.acceso a where a.email = public.mi_email() and a.admin)
$$;

revoke all on function public.es_autorizado() from public, anon;
revoke all on function public.es_admin()      from public, anon;
grant execute on function public.es_autorizado() to authenticated;
grant execute on function public.es_admin()      to authenticated;

drop policy if exists acceso_ver    on public.acceso;
drop policy if exists acceso_crear  on public.acceso;
drop policy if exists acceso_borrar on public.acceso;
create policy acceso_ver    on public.acceso for select to authenticated using (public.es_admin() or email = public.mi_email());
create policy acceso_crear  on public.acceso for insert to authenticated with check (public.es_admin());
create policy acceso_borrar on public.acceso for delete to authenticated using (public.es_admin() and email <> public.mi_email());

-- ---------- 2. Perfiles (nombre y ajustes sincronizados entre dispositivos) ----------
create table if not exists public.perfiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nombre      text check (char_length(nombre) <= 80),
  ajustes     jsonb not null default '{}'::jsonb check (octet_length(ajustes::text) < 50000),
  actualizado timestamptz not null default now()
);
alter table public.perfiles enable row level security;

drop policy if exists perfiles_propios on public.perfiles;
create policy perfiles_propios on public.perfiles for all to authenticated
  using      (id = (select auth.uid()) and public.es_autorizado())
  with check (id = (select auth.uid()) and public.es_autorizado());

-- ---------- 3. Productos ----------
create table if not exists public.productos (
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 40),
  data        jsonb not null check (octet_length(data::text) < 200000),
  actualizado timestamptz not null default now(),
  primary key (owner, id)
);
alter table public.productos enable row level security;

drop policy if exists productos_propios on public.productos;
create policy productos_propios on public.productos for all to authenticated
  using      (owner = (select auth.uid()) and public.es_autorizado())
  with check (owner = (select auth.uid()) and public.es_autorizado());

-- Permisos de la API: solo usuarios identificados (las políticas RLS filtran qué filas)
revoke all on public.acceso, public.perfiles, public.productos from anon;
grant select, insert, delete         on public.acceso    to authenticated;
grant select, insert, update         on public.perfiles  to authenticated;
grant select, insert, update, delete on public.productos to authenticated;

-- Sincronización en tiempo real entre dispositivos
do $$ begin
  alter publication supabase_realtime add table public.productos;
exception when duplicate_object then null; end $$;

-- ---------- 4. El primer usuario que se registra queda como administrador ----------
create or replace function public.al_crear_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.acceso) then
    insert into public.acceso(email, admin) values (lower(new.email), true);
  end if;
  insert into public.perfiles(id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.al_crear_usuario();

-- ---------- 5. Fotos: almacenamiento privado, una carpeta por usuario ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fotos_ver     on storage.objects;
drop policy if exists fotos_subir   on storage.objects;
drop policy if exists fotos_cambiar on storage.objects;
drop policy if exists fotos_borrar  on storage.objects;
create policy fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());
create policy fotos_cambiar on storage.objects for update to authenticated
  using      (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado())
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());
create policy fotos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());

-- Comprobación: debería devolver una fila por tabla con rowsecurity = true
select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('acceso','perfiles','productos');
