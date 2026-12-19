-- Backup of answers before they were changed in bulk (e.g. the Dec 2026 shortening to the
-- original Avine length). Admin/service only; no member access.
create table if not exists public.question_bank_answer_history (
  id bigint generated always as identity primary key,
  question_id integer not null references public.question_bank(id) on delete cascade,
  answer text not null,
  note text,
  saved_at timestamptz not null default now()
);
alter table public.question_bank_answer_history enable row level security;
revoke all on public.question_bank_answer_history from anon, authenticated;

-- To restore one answer:
-- update public.question_bank b set answer = h.answer
-- from public.question_bank_answer_history h where h.question_id = b.id and b.id = <ID> and h.note = 'before shortening (Dec 2026)';
