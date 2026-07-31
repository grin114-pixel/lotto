-- 기존 프로젝트에 복권 종류 컬럼 추가
-- Supabase SQL Editor에서 실행하세요.

alter table lotto_winnings
  add column if not exists lottery_type text not null default '로또 6/45';
