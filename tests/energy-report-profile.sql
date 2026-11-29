-- Append to the migration in place of COMMIT. All fixture changes roll back.
do $$
declare admin_id uuid; sid bigint; cid bigint; code text; token uuid; other_token uuid;
 rid uuid; before_snapshot jsonb; before_notes text; profile jsonb; old_watts numeric;
begin
 select id into admin_id from auth.users where raw_app_meta_data->>'role'='admin' and (banned_until is null or banned_until<now()) limit 1;
 select r.id,s.id,s.client_id,s.system_code,s.public_token,s.panel_power_w,r.snapshot,r.notes
 into rid,sid,cid,code,token,old_watts,before_snapshot,before_notes
 from public.energy_reports r join public."Sistemas" s on s.id=r.system_id where r.status='published' order by r.created_at limit 1;
 select public_token into other_token from public."Sistemas" where id<>sid limit 1;
 if admin_id is null or rid is null or other_token is null then raise exception 'Test requires admin, published report and a second system'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 update public."Clientes" set full_name='SOLARIS rollback profile test' where id=cid;
 update public."Sistemas" set panel_power_w=coalesce(old_watts,500)+5 where id=sid;
 profile:=public.energy_report_list(null,code,rid)->0->'systemDetails';
 if profile->>'client'<>'SOLARIS rollback profile test' or (profile->>'panelPowerW')::numeric<>coalesce(old_watts,500)+5 or profile->>'systemCode'<>code then raise exception 'Current installation not reflected'; end if;
 if (select snapshot from public.energy_reports where id=rid) is distinct from before_snapshot or (select notes from public.energy_reports where id=rid) is distinct from before_notes then raise exception 'Imported snapshot or authored notes changed'; end if;
 if (public.energy_report_list(token,null,rid)->0->'systemDetails') is distinct from profile then raise exception 'PDF views have different profile data'; end if;
 if jsonb_array_length(public.energy_report_list(other_token,null,rid))<>0 then raise exception 'Cross-property leak'; end if;
 if (public.energy_report_list(token,null,rid)->0->'snapshot') ?| array['rows','quality'] then raise exception 'Raw or administrative data leaked'; end if;
 if profile ?| array['phone','email','notes','publicToken'] then raise exception 'Unnecessary profile fields exposed'; end if;
 update public.energy_reports set status='draft' where id=rid;
 if jsonb_array_length(public.energy_report_list(token,null,rid))<>0 then raise exception 'Draft leaked'; end if;
 perform set_config('request.jwt.claims','{"role":"anon"}',true);
 begin perform public.energy_report_list(null,code,rid);raise exception 'Anonymous admin access';exception when insufficient_privilege then null;end;
 if has_table_privilege('anon','public.energy_reports','select') then raise exception 'Anonymous table access'; end if;
end $$;
select 'PASS: current metadata, unchanged measurements and notes, same PDF data, draft privacy and system isolation' as result;
rollback;
