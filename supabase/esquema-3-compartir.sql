-- =====================================================================
-- Inventario de venta · parte 3: inventario compartido y escaparate personalizable
-- Ejecutar en: Supabase › SQL Editor › New query › pegar › Run
-- (Requiere las partes 1 y 2. Se puede repetir sin perder datos.)
-- =====================================================================

-- ---------- 1. Con quién comparte cada usuario su inventario ----------
create table if not exists public.compartidos (
  owner    uuid not null references auth.users(id) on delete cascade,
  invitado uuid not null references auth.users(id) on delete cascade,
  creado   timestamptz not null default now(),
  primary key (owner, invitado),
  check (owner <> invitado)
);
alter table public.compartidos enable row level security;
drop policy if exists compartidos_ver    on public.compartidos;
drop policy if exists compartidos_borrar on public.compartidos;
create policy compartidos_ver    on public.compartidos for select to authenticated using (owner = (select auth.uid()) or invitado = (select auth.uid()));
create policy compartidos_borrar on public.compartidos for delete to authenticated using (owner = (select auth.uid()) or invitado = (select auth.uid()));
revoke all on public.compartidos from anon;
grant select, delete on public.compartidos to authenticated;

-- ¿Puede el usuario actual editar el inventario de "dueno"?
create or replace function public.puede_editar(dueno uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.es_autorizado() and (
    dueno = auth.uid()
    or exists (select 1 from public.compartidos c where c.owner = dueno and c.invitado = auth.uid()))
$$;
-- Igual, para carpetas de fotos (nombre de carpeta = id del dueño)
create or replace function public.puede_editar_carpeta(carpeta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.es_autorizado() and (
    carpeta = auth.uid()::text
    or exists (select 1 from public.compartidos c where c.owner::text = carpeta and c.invitado = auth.uid()))
$$;
revoke all on function public.puede_editar(uuid) from public, anon;
revoke all on function public.puede_editar_carpeta(text) from public, anon;
grant execute on function public.puede_editar(uuid) to authenticated;
grant execute on function public.puede_editar_carpeta(text) to authenticated;

-- Compartir mi inventario con otro usuario autorizado (por email)
create or replace function public.compartir_inventario(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_mail text := lower(trim(p_email));
begin
  if not public.es_autorizado() then raise exception 'no_autorizado'; end if;
  if not exists (select 1 from public.acceso a where a.email = v_mail) then return 'email_no_autorizado'; end if;
  select u.id into v_id from auth.users u where lower(u.email) = v_mail;
  if v_id is null then return 'sin_cuenta'; end if;
  if v_id = auth.uid() then return 'eres_tu'; end if;
  insert into public.compartidos(owner, invitado) values (auth.uid(), v_id) on conflict do nothing;
  return 'ok';
end $$;
revoke all on function public.compartir_inventario(text) from public, anon;
grant execute on function public.compartir_inventario(text) to authenticated;

-- Lista de compartidos (míos y conmigo) con nombres y emails
create or replace function public.mis_compartidos()
returns table(owner uuid, owner_email text, owner_nombre text, invitado uuid, invitado_email text, invitado_nombre text)
language sql stable security definer set search_path = '' as $$
  select c.owner, uo.email::text, po.nombre, c.invitado, ui.email::text, pi.nombre
  from public.compartidos c
  join auth.users uo on uo.id = c.owner
  join auth.users ui on ui.id = c.invitado
  left join public.perfiles po on po.id = c.owner
  left join public.perfiles pi on pi.id = c.invitado
  where public.es_autorizado() and (c.owner = auth.uid() or c.invitado = auth.uid())
$$;
revoke all on function public.mis_compartidos() from public, anon;
grant execute on function public.mis_compartidos() to authenticated;

-- ---------- 2. Permisos: el dueño y sus invitados pueden editar el inventario ----------
drop policy if exists productos_propios on public.productos;
create policy productos_propios on public.productos for all to authenticated
  using (public.puede_editar(owner)) with check (public.puede_editar(owner));

drop policy if exists publicados_propio on public.publicados;
create policy publicados_propio on public.publicados for all to authenticated
  using (public.puede_editar(owner)) with check (public.puede_editar(owner));

drop policy if exists fotos_ver     on storage.objects;
drop policy if exists fotos_subir   on storage.objects;
drop policy if exists fotos_cambiar on storage.objects;
drop policy if exists fotos_borrar  on storage.objects;
create policy fotos_ver     on storage.objects for select to authenticated using (bucket_id = 'fotos' and public.puede_editar_carpeta((storage.foldername(name))[1]));
create policy fotos_subir   on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.puede_editar_carpeta((storage.foldername(name))[1]));
create policy fotos_cambiar on storage.objects for update to authenticated using (bucket_id = 'fotos' and public.puede_editar_carpeta((storage.foldername(name))[1])) with check (bucket_id = 'fotos' and public.puede_editar_carpeta((storage.foldername(name))[1]));
create policy fotos_borrar  on storage.objects for delete to authenticated using (bucket_id = 'fotos' and public.puede_editar_carpeta((storage.foldername(name))[1]));

drop policy if exists publico_ver     on storage.objects;
drop policy if exists publico_subir   on storage.objects;
drop policy if exists publico_cambiar on storage.objects;
drop policy if exists publico_borrar  on storage.objects;
create policy publico_ver     on storage.objects for select to authenticated using (bucket_id = 'publico' and public.puede_editar_carpeta((storage.foldername(name))[1]));
create policy publico_subir   on storage.objects for insert to authenticated with check (bucket_id = 'publico' and public.puede_editar_carpeta((storage.foldername(name))[1]));
create policy publico_cambiar on storage.objects for update to authenticated using (bucket_id = 'publico' and public.puede_editar_carpeta((storage.foldername(name))[1])) with check (bucket_id = 'publico' and public.puede_editar_carpeta((storage.foldername(name))[1]));
create policy publico_borrar  on storage.objects for delete to authenticated using (bucket_id = 'publico' and public.puede_editar_carpeta((storage.foldername(name))[1]));

-- ---------- 3. Escaparate personalizable ----------
alter table public.escaparates add column if not exists acento text check (acento is null or acento ~ '^#[0-9a-fA-F]{6}$');
alter table public.escaparates add column if not exists info   text check (char_length(info) <= 400);

select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('compartidos','escaparates','publicados','productos');
