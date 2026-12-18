-- ORERA — Migration 004: Bucket "Midia" (Leitura pública e escrita autenticada)
-- Execute este ficheiro no SQL Editor do painel Supabase caso já tenha executado a migration 003.
-- Idempotente e seguro para reexecução.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'Midia',
  'Midia',
  true,
  10485760,
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
)
on conflict (id) do update
set
  name = 'Midia',
  public = true,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

-- Remover políticas antigas do bucket anterior (caso existam)
drop policy if exists "Leitura pública de ficheiros orera-media" on storage.objects;
drop policy if exists "Upload editorial em orera-media" on storage.objects;
drop policy if exists "Actualização editorial em orera-media" on storage.objects;
drop policy if exists "Remoção segura em orera-media" on storage.objects;

-- 1. Leitura pública para visitantes e utilizadores autenticados
drop policy if exists "Leitura pública de ficheiros Midia" on storage.objects;
create policy "Leitura pública de ficheiros Midia"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'Midia');

-- 2. Escrita autenticada (publicações/banners pela equipa editorial e avatares pelo próprio utilizador)
drop policy if exists "Escrita autenticada em Midia" on storage.objects;
create policy "Escrita autenticada em Midia"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'Midia'
    and (
      public.is_orera_editorial()
      or (storage.foldername(name))[1] = 'avatars' and (storage.foldername(name))[2] = auth.uid()::text
    )
  );

-- 3. Actualização apenas pelo proprietário do ficheiro ou equipa editorial
drop policy if exists "Actualização segura em Midia" on storage.objects;
create policy "Actualização segura em Midia"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'Midia'
    and (
      public.is_orera_editorial()
      or owner = auth.uid()
    )
  )
  with check (
    bucket_id = 'Midia'
    and (
      public.is_orera_editorial()
      or owner = auth.uid()
    )
  );

-- 4. Remoção apenas pelo proprietário do ficheiro ou superadministrador
drop policy if exists "Remoção segura em Midia" on storage.objects;
create policy "Remoção segura em Midia"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'Midia'
    and (
      public.is_orera_superadmin()
      or owner = auth.uid()
    )
  );
