-- 034 : portal_open renvoie de nouveau 'abi' (perdu à la redéfinition de 014) -> libellés/liens des versions alternatives (64/32 bits)
CREATE OR REPLACE FUNCTION public.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$
  SELECT admin.portal_open(p_token, p_device)
      || jsonb_build_object(
           'consentAt', (SELECT t.consented_at FROM docs.test_testers t WHERE t.invite_token = p_token),
           'logoUrl',   (SELECT cs.company_logo_url FROM public.company_settings cs ORDER BY cs.updated_at DESC NULLS LAST LIMIT 1),
           'releases',  COALESCE((SELECT jsonb_agg(jsonb_build_object('platform', r.platform, 'abi', r.abi, 'version', r.version, 'build', r.build,
                                   'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes) ORDER BY r.created_at DESC)
                           FROM docs.test_testers t
                           JOIN docs.test_campaigns c ON c.id_campaign = t.campaign_id
                           JOIN docs.app_releases r ON r.is_published AND r.version = c.app_build
                          WHERE t.invite_token = p_token), '[]'::jsonb),
           'feedbacks', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', f.kind, 'doneCount', f.done_count))
                           FROM docs.test_feedback f JOIN docs.test_testers t ON t.id_tester = f.tester_id
                          WHERE t.invite_token = p_token), '[]'::jsonb))
$$;
GRANT EXECUTE ON FUNCTION public.portal_open(text,jsonb) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
