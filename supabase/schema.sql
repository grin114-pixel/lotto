-- 로또 대박 앱을 위한 Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 그대로 붙여넣고 실행하세요.

-- 1) 구매 설정 (시작일 / 주당 구매 금액) - 단일 행만 사용
create table if not exists lotto_settings (
  id integer primary key default 1,
  start_date date not null default '2026-01-26',
  weekly_amount integer not null default 10000,
  updated_at timestamptz not null default now()
);

insert into lotto_settings (id, start_date, weekly_amount)
values (1, '2026-01-26', 10000)
on conflict (id) do nothing;

-- 2) 당첨 내역
create table if not exists lotto_winnings (
  id uuid primary key default gen_random_uuid(),
  win_date date not null,
  amount integer not null check (amount >= 0),
  lottery_type text not null default '로또 6/45',
  created_at timestamptz not null default now()
);

-- 기존 테이블에 컬럼이 없을 때 추가
alter table lotto_winnings
  add column if not exists lottery_type text not null default '로또 6/45';

create index if not exists lotto_winnings_win_date_idx on lotto_winnings (win_date desc);

-- 3) 행 수준 보안(RLS) 활성화
alter table lotto_settings enable row level security;
alter table lotto_winnings enable row level security;

-- 4) 개인용 앱이라 로그인 없이 anon key로 전체 CRUD를 허용합니다.
--    (앱 URL과 anon key를 아는 사람만 접근 가능 - 공개 배포 시에는 인증 추가를 권장합니다.)
drop policy if exists "allow all on lotto_settings" on lotto_settings;
create policy "allow all on lotto_settings" on lotto_settings
  for all using (true) with check (true);

drop policy if exists "allow all on lotto_winnings" on lotto_winnings;
create policy "allow all on lotto_winnings" on lotto_winnings
  for all using (true) with check (true);
