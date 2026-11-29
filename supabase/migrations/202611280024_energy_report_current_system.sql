begin;
-- Resolve the current installation only after the existing report authorization.
-- No imported data, report status, conclusions, permissions or tables are changed.
create or replace function public.energy_report_list(p_token uuid default null,p_system_code text default null,p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare sid bigint; admin_mode boolean:=p_system_code is not null; result jsonb;
begin
 if admin_mode then
  if private.current_portal_role()<>'admin' then raise exception using errcode='42501',message='Administrator access required'; end if;
  select id into sid from public."Sistemas" where system_code=p_system_code;
 else select id into sid from public."Sistemas" where public_token=p_token; end if;
 if sid is null then raise exception using errcode='42501',message='Reportes no disponibles'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',r.id,'folio',r.folio,'system_code',s.system_code,'title',r.title,'notes',r.notes,
  'status',r.status,'revision',r.revision,'created_at',r.created_at,'published_at',r.published_at,
  'systemDetails',jsonb_build_object('systemCode',s.system_code,'client',coalesce(c.full_name,''),
   'location',coalesce(s.adress,''),'numPanels',s.num_panels,'panelPowerW',s.panel_power_w,
   'equipment',concat_ws(' / ',nullif(s.panel_brand,''),nullif(s.inverter_model,''))),
  'snapshot',case when admin_mode then r.snapshot-'rows'
   else (r.snapshot-'rows'-'quality'-'errors'-'warnings') || jsonb_build_object('errors','[]'::jsonb,'warnings','[]'::jsonb) end
 ) order by r.period_start desc,r.created_at desc),'[]'::jsonb)
 into result from public.energy_reports r join public."Sistemas" s on s.id=r.system_id
 left join public."Clientes" c on c.id=s.client_id
 where r.system_id=sid and (admin_mode or r.status='published') and (p_id is null or r.id=p_id);
 return result;
end $$;
notify pgrst, 'reload schema';
commit;
