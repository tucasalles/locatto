-- Bucket público para fotos de profissionais (path: {company_id}/{professional_id}.ext)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'professional-photos',
  'professional-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Public read professional photos"
ON storage.objects FOR SELECT
USING (bucket_id = 'professional-photos');

CREATE POLICY "Members upload professional photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'professional-photos'
  AND public.has_company_access(((storage.foldername(name))[1])::uuid)
);

CREATE POLICY "Members update professional photos"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'professional-photos'
  AND public.has_company_access(((storage.foldername(name))[1])::uuid)
);

CREATE POLICY "Members delete professional photos"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'professional-photos'
  AND public.has_company_access(((storage.foldername(name))[1])::uuid)
);
