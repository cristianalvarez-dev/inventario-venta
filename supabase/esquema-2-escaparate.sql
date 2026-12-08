-- =====================================================================
-- Inventario de venta · parte 2: escaparate público y configuración compartida
-- Ejecutar en: Supabase › SQL Editor › New query › pegar › Run
-- (Requiere haber ejecutado antes esquema.sql. Se puede repetir sin perder datos.)
-- =====================================================================

-- ---------- 1. Configuración compartida (la edita el administrador, la leen los autorizados) ----------
create table if not exists public.config (
  id          int primary key default 1 check (id = 1),
  ajustes     jsonb not null default '{}'::jsonb check (octet_length(ajustes::text) < 20000),
  actualizado timestamptz not null default now()
);
insert into public.config(id) values (1) on conflict do nothing;
alter table public.config enable row level security;
drop policy if exists config_leer on public.config;
drop policy if exists config_editar on public.config;
create policy config_leer   on public.config for select to authenticated using (public.es_autorizado());
create policy config_editar on public.config for update to authenticated using (public.es_admin()) with check (public.es_admin());
revoke all on public.config from anon;
grant select, update on public.config to authenticated;

-- ---------- 2. Escaparates (uno por usuario, visibles para cualquiera) ----------
create table if not exists public.escaparates (
  owner       uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  nombre      text check (char_length(nombre) <= 80),
  descripcion text check (char_length(descripcion) <= 200),
  ciudad      text check (char_length(ciudad) <= 60),
  whatsapp    text check (whatsapp is null or whatsapp = '' or whatsapp ~ '^[0-9]{6,15}$'),
  email       text check (char_length(email) <= 120),
  actualizado timestamptz not null default now()
);
alter table public.escaparates enable row level security;
drop policy if exists escaparates_ver    on public.escaparates;
drop policy if exists escaparates_propio on public.escaparates;
create policy escaparates_ver    on public.escaparates for select to anon, authenticated using (true);
create policy escaparates_propio on public.escaparates for all to authenticated
  using      (owner = (select auth.uid()) and public.es_autorizado())
  with check (owner = (select auth.uid()) and public.es_autorizado());
grant select on public.escaparates to anon, authenticated;
grant insert, update, delete on public.escaparates to authenticated;

-- ---------- 3. Productos publicados (solo los datos públicos; nunca coste, notas, etc.) ----------
create table if not exists public.publicados (
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 40),
  data        jsonb not null check (octet_length(data::text) < 50000),
  actualizado timestamptz not null default now(),
  primary key (owner, id)
);
alter table public.publicados enable row level security;
drop policy if exists publicados_ver    on public.publicados;
drop policy if exists publicados_propio on public.publicados;
create policy publicados_ver on public.publicados for select to anon, authenticated
  using (exists (select 1 from public.escaparates e where e.owner = publicados.owner));
create policy publicados_propio on public.publicados for all to authenticated
  using      (owner = (select auth.uid()) and public.es_autorizado())
  with check (owner = (select auth.uid()) and public.es_autorizado());
grant select on public.publicados to anon, authenticated;
grant insert, update, delete on public.publicados to authenticated;

-- ---------- 4. Fotos públicas del escaparate (copia de las fotos de los productos publicados) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('publico', 'publico', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists publico_ver     on storage.objects;
drop policy if exists publico_subir   on storage.objects;
drop policy if exists publico_cambiar on storage.objects;
drop policy if exists publico_borrar  on storage.objects;
-- Solo el dueño puede listar su carpeta; las fotos se ven por su enlace público
create policy publico_ver on storage.objects for select to authenticated
  using (bucket_id = 'publico' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy publico_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'publico' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());
create policy publico_cambiar on storage.objects for update to authenticated
  using      (bucket_id = 'publico' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado())
  with check (bucket_id = 'publico' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());
create policy publico_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'publico' and (storage.foldername(name))[1] = (select auth.uid())::text and public.es_autorizado());

select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('config','escaparates','publicados');
