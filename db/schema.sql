-- Verbatim only. Apply to a dedicated empty Supabase project after review.
-- Not yet applied or integration-tested. Never run against Sager or DE-JURE.
begin;
create extension if not exists vector with schema extensions;

create table public.verbatim_sources (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('youtube','zoom','file','authorized_url')),
 canonical_url text, storage_path text, title text,
 status text not null default 'queued' check(status in ('queued','fetching','transcribing','indexing','review','partial','failed','deleted')),
 duration_seconds numeric check(duration_seconds is null or duration_seconds >= 0),
 language text, coverage jsonb not null default '{}', error_code text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,owner_id), unique(owner_id,canonical_url),
 check(canonical_url is not null or storage_path is not null),
 check(storage_path is null or split_part(storage_path,'/',1)=owner_id::text)
);
create table public.verbatim_segments (
 id uuid primary key default gen_random_uuid(),
 source_id uuid not null, owner_id uuid not null,
 ordinal integer not null check(ordinal>=0),
 start_seconds numeric, end_seconds numeric,
 speaker_label text, original_text text not null check(length(original_text) between 1 and 30000),
 provenance text not null check(provenance in ('machine','imported')),
 uncertain boolean not null default true, verified_at timestamptz,
 embedding extensions.vector(768), embedding_model text,
 search_vector tsvector generated always as (to_tsvector('simple'::regconfig,original_text)) stored,
 foreign key(source_id,owner_id) references public.verbatim_sources(id,owner_id) on delete cascade,
 unique(source_id,ordinal), unique(id,owner_id),
 check((start_seconds is null and end_seconds is null) or (start_seconds is not null and end_seconds is not null and start_seconds >= 0 and end_seconds > start_seconds)),
 check((embedding is null)=(embedding_model is null))
);
create table public.verbatim_revisions (
 id uuid primary key default gen_random_uuid(), segment_id uuid not null, owner_id uuid not null,
 kind text not null check(kind in ('correction','translation','speaker')),
 content text not null, language text, created_at timestamptz not null default now(),
 foreign key(segment_id,owner_id) references public.verbatim_segments(id,owner_id) on delete cascade
);
create table public.verbatim_jobs (
 id uuid primary key default gen_random_uuid(), source_id uuid not null, owner_id uuid not null,
 state text not null default 'queued' check(state in ('queued','running','retry','review','partial','failed','cancelled')),
 attempts integer not null default 0, max_attempts integer not null default 3,
 available_at timestamptz not null default now(), lease_until timestamptz, lease_token uuid, error_code text,
 created_at timestamptz not null default now(),
 foreign key(source_id,owner_id) references public.verbatim_sources(id,owner_id) on delete cascade,
 check(attempts>=0 and max_attempts between 1 and 5)
);
create unique index verbatim_one_live_job on public.verbatim_jobs(source_id) where state in ('queued','running','retry');
create index verbatim_jobs_claim on public.verbatim_jobs(state,available_at,lease_until);
create index verbatim_sources_owner on public.verbatim_sources(owner_id,created_at desc);
create index verbatim_segments_owner on public.verbatim_segments(owner_id,source_id,ordinal);
create index verbatim_segments_search on public.verbatim_segments using gin(search_vector);
create index verbatim_revisions_owner on public.verbatim_revisions(owner_id,segment_id);

alter table public.verbatim_sources enable row level security;
alter table public.verbatim_segments enable row level security;
alter table public.verbatim_revisions enable row level security;
alter table public.verbatim_jobs enable row level security;
revoke all on public.verbatim_sources,public.verbatim_segments,public.verbatim_revisions,public.verbatim_jobs from anon,authenticated;
grant select on public.verbatim_sources,public.verbatim_segments,public.verbatim_revisions,public.verbatim_jobs to authenticated;
grant all on public.verbatim_sources,public.verbatim_segments,public.verbatim_revisions,public.verbatim_jobs to service_role;
create policy verbatim_sources_read on public.verbatim_sources for select to authenticated using ((select auth.uid())=owner_id);
create policy verbatim_segments_read on public.verbatim_segments for select to authenticated using ((select auth.uid())=owner_id);
create policy verbatim_revisions_read on public.verbatim_revisions for select to authenticated using ((select auth.uid())=owner_id);
create policy verbatim_jobs_read on public.verbatim_jobs for select to authenticated using ((select auth.uid())=owner_id);

-- All mutations go through server endpoints that validate user JWT and owner.
-- Only service_role can claim worker jobs. Expired jobs may be reclaimed.
create function public.verbatim_claim_job() returns setof public.verbatim_jobs
language sql security invoker set search_path=public,pg_temp as $$
 with candidate as (
 select id from public.verbatim_jobs where attempts<max_attempts and
 ((state in ('queued','retry') and available_at<=now()) or (state='running' and lease_until<now()))
 order by available_at,created_at for update skip locked limit 1
 ) update public.verbatim_jobs j set state='running',attempts=j.attempts+1,
 lease_until=now()+interval '10 minutes',lease_token=gen_random_uuid()
 from candidate c where j.id=c.id returning j.*;
$$;
revoke all on function public.verbatim_claim_job() from public,anon,authenticated;
grant execute on function public.verbatim_claim_job() to service_role;

-- Search respects RLS, filters embedding model, returns original text separately from revisions.
create function public.verbatim_search(q text, q_embedding extensions.vector(768) default null,
 q_model text default null, only_source uuid default null, result_limit integer default 30)
returns table(segment_id uuid,source_id uuid,title text,canonical_url text,start_seconds numeric,end_seconds numeric,
 speaker_label text,original_text text,uncertain boolean,verified_at timestamptz,score double precision)
language sql stable security invoker set search_path=public,extensions,pg_temp as $$
 with scored as (
 select t.id,t.source_id,s.title,s.canonical_url,t.start_seconds,t.end_seconds,t.speaker_label,t.original_text,t.uncertain,t.verified_at,
 case when length(trim(q))>0 and position(lower(trim(q)) in lower(t.original_text))>0 then 2.0
 else ts_rank_cd(t.search_vector,websearch_to_tsquery('simple',q))::double precision end as lexical,
 case when q_embedding is not null and t.embedding is not null and t.embedding_model=q_model
 then greatest(0,1-(t.embedding <=> q_embedding)) else 0 end as semantic
 from public.verbatim_segments t join public.verbatim_sources s on s.id=t.source_id and s.owner_id=t.owner_id
 where t.owner_id=(select auth.uid()) and (only_source is null or t.source_id=only_source)
 and s.status in ('review','partial')
 )
 select id,source_id,title,canonical_url,start_seconds,end_seconds,speaker_label,original_text,uncertain,verified_at,
 greatest(lexical,semantic) from scored where lexical>0 or semantic>=0.55
 order by greatest(lexical,semantic) desc,id limit greatest(1,least(coalesce(result_limit,30),100))
$$;
revoke all on function public.verbatim_search(text,extensions.vector,text,uuid,integer) from public,anon;
grant execute on function public.verbatim_search(text,extensions.vector,text,uuid,integer) to authenticated;

insert into storage.buckets(id,name,public) values('verbatim-private','verbatim-private',false)
on conflict(id) do update set public=false;
create policy verbatim_media_read on storage.objects for select to authenticated
using(bucket_id='verbatim-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy verbatim_media_upload on storage.objects for insert to authenticated
with check(bucket_id='verbatim-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- Deletion goes through the authorized server so DB rows and derivatives are cleaned up.
commit;
