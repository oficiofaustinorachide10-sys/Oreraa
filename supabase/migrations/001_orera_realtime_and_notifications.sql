-- ORERA — Supabase Schema, RLS Policies, Realtime & Content Notification Triggers
-- Execute este ficheiro no SQL Editor do painel Supabase do projecto.

create extension if not exists pgcrypto;

-- 1. Perfis de utilizadores sincronizados com Google / Supabase Auth
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  avatar_url text not null default '',
  role text not null default 'visitante',
  profile_completed boolean not null default false,
  email_notifications boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Perfis visíveis para contadores e autoria" on public.profiles;
create policy "Perfis visíveis para contadores e autoria"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "Utilizador cria o próprio perfil" on public.profiles;
create policy "Utilizador cria o próprio perfil"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Utilizador actualiza o próprio perfil" on public.profiles;
create policy "Utilizador actualiza o próprio perfil"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Likes em Estrela por Publicação / Projecto / Evento
create table if not exists public.publication_likes (
  id bigint generated always as identity primary key,
  entity_type text not null check (entity_type in ('news', 'project', 'event')),
  entity_id bigint not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (entity_type, entity_id, user_id)
);

alter table public.publication_likes enable row level security;

drop policy if exists "Leitura pública de likes em estrela" on public.publication_likes;
create policy "Leitura pública de likes em estrela"
  on public.publication_likes for select
  to anon, authenticated
  using (true);

drop policy if exists "Utilizador autenticado dá like em estrela" on public.publication_likes;
create policy "Utilizador autenticado dá like em estrela"
  on public.publication_likes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Utilizador autenticado remove o próprio like" on public.publication_likes;
create policy "Utilizador autenticado remove o próprio like"
  on public.publication_likes for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Comentários em Tempo Real
create table if not exists public.publication_comments (
  id bigint generated always as identity primary key,
  entity_type text not null check (entity_type in ('news', 'project', 'event')),
  entity_id bigint not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  author_avatar text not null default '',
  content text not null check (char_length(trim(content)) >= 2 and char_length(content) <= 1500),
  created_at timestamptz not null default now()
);

alter table public.publication_comments enable row level security;

drop policy if exists "Leitura pública de comentários" on public.publication_comments;
create policy "Leitura pública de comentários"
  on public.publication_comments for select
  to anon, authenticated
  using (true);

drop policy if exists "Utilizador autenticado comenta com o próprio perfil" on public.publication_comments;
create policy "Utilizador autenticado comenta com o próprio perfil"
  on public.publication_comments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Autor ou equipa elimina comentário" on public.publication_comments;
create policy "Autor ou equipa elimina comentário"
  on public.publication_comments for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role in ('editor', 'coordenador', 'administrador', 'superadministrador')
    )
  );

-- 4. Contador de Visualizações em Tempo Real
create table if not exists public.publication_views (
  entity_type text not null check (entity_type in ('news', 'project', 'event')),
  entity_id bigint not null,
  views_count bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (entity_type, entity_id)
);

alter table public.publication_views enable row level security;

drop policy if exists "Leitura pública de visualizações" on public.publication_views;
create policy "Leitura pública de visualizações"
  on public.publication_views for select
  to anon, authenticated
  using (true);

create or replace function public.increment_publication_view(
  p_entity_type text,
  p_entity_id bigint
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next bigint;
begin
  if p_entity_type not in ('news', 'project', 'event') then
    raise exception 'Tipo de publicação inválido: %', p_entity_type;
  end if;

  insert into public.publication_views (entity_type, entity_id, views_count, updated_at)
  values (p_entity_type, p_entity_id, 1, now())
  on conflict (entity_type, entity_id)
  do update set
    views_count = public.publication_views.views_count + 1,
    updated_at = now()
  returning views_count into v_next;

  return v_next;
end;
$$;

grant execute on function public.increment_publication_view(text, bigint) to anon, authenticated;

-- 5. Tabelas de Conteúdo no Supabase (para sincronização e gatilho de e-mails)
create table if not exists public.projects (
  id bigint generated by default as identity primary key,
  title text not null,
  category text not null,
  description text not null,
  image_url text not null default '',
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.news (
  id bigint generated by default as identity primary key,
  title text not null,
  slug text not null,
  category text not null,
  excerpt text not null,
  content text not null,
  cover_image text not null default '',
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id bigint generated by default as identity primary key,
  title text not null,
  category text not null,
  description text not null,
  event_date text not null,
  event_time text not null default '',
  location text not null default '',
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.projects enable row level security;
alter table public.news enable row level security;
alter table public.events enable row level security;

drop policy if exists "Leitura pública de projectos publicados" on public.projects;
create policy "Leitura pública de projectos publicados"
  on public.projects for select to anon, authenticated using (is_published = true);

drop policy if exists "Leitura pública de notícias publicadas" on public.news;
create policy "Leitura pública de notícias publicadas"
  on public.news for select to anon, authenticated using (is_published = true);

drop policy if exists "Leitura pública de eventos publicados" on public.events;
create policy "Leitura pública de eventos publicados"
  on public.events for select to anon, authenticated using (is_published = true);

-- 6. Activar Supabase Realtime para contadores, likes, comentários e perfis
do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.publication_likes;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.publication_comments;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.publication_views;
exception when duplicate_object then null;
end $$;

-- 7. Gatilho automático para notificar utilizadores via Edge Function "notify-new-content"
-- Nota: No painel Supabase -> Database -> Webhooks, pode também ligar directamente os eventos
-- INSERT nas tabelas projects, news e events para a Edge Function `notify-new-content`.
create or replace function public.trigger_notify_new_content()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entity_type text;
  v_summary text;
  v_fn_url text;
  v_anon_key text;
begin
  if coalesce(new.is_published, true) = false then
    return new;
  end if;

  if tg_table_name = 'projects' then
    v_entity_type := 'project';
    v_summary := coalesce(new.description, '');
  elsif tg_table_name = 'news' then
    v_entity_type := 'news';
    v_summary := coalesce(new.excerpt, new.content, '');
  elsif tg_table_name = 'events' then
    v_entity_type := 'event';
    v_summary := coalesce(new.description, '');
  else
    return new;
  end if;

  v_fn_url := current_setting('app.settings.notify_edge_function_url', true);
  v_anon_key := current_setting('app.settings.supabase_anon_key', true);

  if v_fn_url is not null and v_fn_url <> '' and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform net.http_post(
      url := v_fn_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || coalesce(v_anon_key, '')
      ),
      body := jsonb_build_object(
        'entityType', v_entity_type,
        'entityId', new.id,
        'title', new.title,
        'summary', left(v_summary, 280)
      )
    );
  end if;

  return new;
end;
$$;

drop trigger if exists on_project_published_notify on public.projects;
create trigger on_project_published_notify
  after insert on public.projects
  for each row execute function public.trigger_notify_new_content();

drop trigger if exists on_news_published_notify on public.news;
create trigger on_news_published_notify
  after insert on public.news
  for each row execute function public.trigger_notify_new_content();

drop trigger if exists on_event_published_notify on public.events;
create trigger on_event_published_notify
  after insert on public.events
  for each row execute function public.trigger_notify_new_content();
