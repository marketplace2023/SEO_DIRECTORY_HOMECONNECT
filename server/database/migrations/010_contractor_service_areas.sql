BEGIN;
CREATE TABLE IF NOT EXISTS contractor_specialty (
  namespace TEXT NOT NULL,
  contractor_id TEXT NOT NULL,
  contractor_kind TEXT NOT NULL DEFAULT 'contractor' CHECK (contractor_kind='contractor'),
  specialty_kind TEXT NOT NULL CHECK (specialty_kind IN ('category','subcategory')),
  specialty_id TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false CHECK (NOT is_primary OR specialty_kind='category'),
  position INTEGER NOT NULL,
  PRIMARY KEY(namespace,contractor_id,specialty_kind,specialty_id),
  FOREIGN KEY(namespace,contractor_kind,contractor_id) REFERENCES res_partner(namespace,kind,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS contractor_specialty_primary
  ON contractor_specialty(namespace,contractor_id) WHERE is_primary;
CREATE INDEX IF NOT EXISTS contractor_specialty_directory
  ON contractor_specialty(namespace,specialty_kind,specialty_id);
CREATE TABLE IF NOT EXISTS contractor_city (
  namespace TEXT NOT NULL,
  contractor_id TEXT NOT NULL,
  contractor_kind TEXT NOT NULL DEFAULT 'contractor' CHECK (contractor_kind='contractor'),
  city_id TEXT NOT NULL,
  city_name TEXT NOT NULL,
  catalog_id TEXT,
  position INTEGER NOT NULL,
  PRIMARY KEY(namespace,contractor_id,city_id),
  FOREIGN KEY(namespace,contractor_kind,contractor_id) REFERENCES res_partner(namespace,kind,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS contractor_city_directory ON contractor_city(namespace,city_id);

INSERT INTO contractor_specialty(namespace,contractor_id,specialty_kind,specialty_id,is_primary,position)
SELECT namespace,id,'category',data->>'categoryId',true,0 FROM res_partner
WHERE kind='contractor' AND data->>'categoryId' IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO contractor_specialty(namespace,contractor_id,specialty_kind,specialty_id,position)
SELECT p.namespace,p.id,a.kind,v.value,v.ordinality FROM res_partner p
CROSS JOIN (VALUES ('category','secondaryCategoryIds'),('subcategory','subcategoryIds')) a(kind,field)
CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(p.data->a.field,'[]'::jsonb)) WITH ORDINALITY v(value,ordinality)
WHERE p.kind='contractor' ON CONFLICT DO NOTHING;
INSERT INTO contractor_city(namespace,contractor_id,city_id,city_name,position)
SELECT p.namespace,p.id,'legacy:' || lower(trim(c.value)),c.value,c.ordinality FROM res_partner p
CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(p.data->'coverage','[]'::jsonb)) WITH ORDINALITY c(value,ordinality)
WHERE p.kind='contractor' AND trim(c.value)<>'' ON CONFLICT DO NOTHING;
INSERT INTO schema_migration(id) VALUES('010_contractor_service_areas') ON CONFLICT DO NOTHING;
COMMIT;
