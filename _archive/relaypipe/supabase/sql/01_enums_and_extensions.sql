-- 01_enums_and_extensions.sql
-- Run first in Supabase SQL Editor.

create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('customer', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'pending_payment',
    'paid_queued',
    'in_progress',
    'delivered',
    'needs_review',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.output_format as enum (
    'csv',
    'json',
    'csv_json',
    'parquet'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum (
    'initialized',
    'verified',
    'failed',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.message_status as enum (
    'unread',
    'read',
    'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.job_status as enum (
    'queued',
    'running',
    'completed',
    'failed'
  );
exception when duplicate_object then null; end $$;
