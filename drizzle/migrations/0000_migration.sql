CREATE TABLE public.service_requests (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL,
  hospital_id text NOT NULL,
  technician_id text,
  status text NOT NULL,
  order_id text,
  analysis_pending boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL,
  body jsonb NOT NULL
);
CREATE INDEX service_requests_org_queue ON public.service_requests (organization_id, created_at DESC, id);
CREATE UNIQUE INDEX service_requests_work_order ON public.service_requests (organization_id, order_id) WHERE order_id IS NOT NULL;
CREATE INDEX service_requests_org_technician ON public.service_requests (organization_id, technician_id) WHERE technician_id IS NOT NULL;
GRANT ALL ON public.service_requests TO service_role;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;