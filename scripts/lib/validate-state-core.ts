/**
 * validate-state-core — check a project record against the schema, with no deps.
 *
 * Why hand-written and not ajv: this repo has no package.json and no lockfile,
 * so adding a validator means adding a dependency tree to a project that has
 * deliberately had none. The subset of JSON Schema the record actually uses is
 * small — type, required, enum, items, properties, pattern, format(date-time),
 * minLength — and implementing exactly that is a page of code whose failures
 * are readable in Persian instead of "$.milestones[0].acceptance should be
 * string".
 *
 * What this deliberately does NOT do, stated so nobody assumes it:
 *
 *   - it does not resolve $ref, allOf/anyOf/oneOf, or remote schemas
 *   - it treats `additionalProperties: true` as "anything goes", which is what
 *     the record needs (discovery writes fields the type does not declare)
 *   - `format: date-time` is checked as "parses to a real date", not against
 *     RFC 3339's every corner
 *
 * A validator that quietly ignores a keyword it does not know is worse than no
 * validator: it reports green on a document it never checked. So the keyword
 * set is closed — an unknown keyword in the schema is itself an error.
 */

export type SchemaError = { path: string; message: string };

const KNOWN_KEYWORDS = new Set([
  "$schema", "$id", "$comment", "title", "description",
  "type", "required", "properties", "additionalProperties",
  "items", "enum", "pattern", "format", "minLength", "maxLength", "not",
  "$comment-extra",
]);

const KNOWN_FORMATS = new Set(["date-time"]);

/** Walk the schema and reject any keyword the validator would ignore. */
export function auditSchema(schema: unknown, path = "$"): SchemaError[] {
  const errors: SchemaError[] = [];
  if (schema == null || typeof schema !== "object" || Array.isArray(schema)) return errors;

  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === "properties" && value && typeof value === "object") {
      for (const [prop, sub] of Object.entries(value as Record<string, unknown>)) {
        errors.push(...auditSchema(sub, `${path}.properties.${prop}`));
      }
      continue;
    }
    if (key === "items") {
      errors.push(...auditSchema(value, `${path}.items`));
      continue;
    }
    if (key === "not") {
      errors.push(...auditSchema(value, `${path}.not`));
      continue;
    }
    if (key === "additionalProperties") {
      if (typeof value === "object" && value !== null) {
        errors.push(...auditSchema(value, `${path}.additionalProperties`));
      }
      continue;
    }
    if (!KNOWN_KEYWORDS.has(key)) {
      errors.push({ path, message: `keyword «${key}» را این اعتبارسنج نمی‌شناسد؛ نادیده‌گرفتنش یعنی سبزِ دروغین.` });
    }
    if (key === "format" && typeof value === "string" && !KNOWN_FORMATS.has(value)) {
      errors.push({ path, message: `format «${value}» پشتیبانی نمی‌شود.` });
    }
  }
  return errors;
}

const typeOf = (v: unknown): string => {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
};

function checkType(value: unknown, want: string | string[]): boolean {
  const wants = Array.isArray(want) ? want : [want];
  const got = typeOf(value);
  return wants.some((w) => w === got || (w === "integer" && got === "number" && Number.isInteger(value)));
}

const isDateTime = (s: string): boolean => {
  // A real date, not just the shape. "2026-13-45T99:99:99Z" matches the regex
  // and is not a date; Date.parse rejects it, which is the check that matters.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(s)) return false;
  return !Number.isNaN(Date.parse(s));
};

export function validate(value: unknown, schema: any, path = "$"): SchemaError[] {
  const errors: SchemaError[] = [];
  if (schema == null || typeof schema !== "object") return errors;

  if (schema.type !== undefined && !checkType(value, schema.type)) {
    const want = Array.isArray(schema.type) ? schema.type.join("|") : schema.type;
    errors.push({ path, message: `نوع باید ${want} باشد، ولی ${typeOf(value)} است.` });
    return errors; // further checks would describe a value of the wrong type
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push({ path, message: `دست‌کم ${schema.minLength} نویسه لازم است، ولی ${value.length} نویسه است.` });
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      errors.push({ path, message: `حداکثر ${schema.maxLength} نویسه مجاز است، ولی ${value.length} نویسه است.` });
    }
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) {
      errors.push({ path, message: `با الگوی «${schema.pattern}» نمی‌خواند.` });
    }
    if (schema.format === "date-time" && !isDateTime(value)) {
      errors.push({ path, message: `تاریخ‌وزمان معتبر نیست: ${value}` });
    }
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((x: unknown) => x === value)) {
    errors.push({ path, message: `باید یکی از ${schema.enum.map((x: unknown) => JSON.stringify(x)).join(" | ")} باشد، ولی ${JSON.stringify(value)} است.` });
  }

  if (schema.not && typeof schema.not === "object") {
    if (validate(value, schema.not, path).length === 0) {
      errors.push({ path, message: `مقدار نباید با الگوی ممنوع بخواند.` });
    }
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((item, i) => errors.push(...validate(item, schema.items, `${path}[${i}]`)));
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;

    for (const key of schema.required ?? []) {
      if (!(key in obj)) errors.push({ path, message: `فیلد اجباری «${key}» نیست.` });
    }

    const props = schema.properties ?? {};
    for (const [key, sub] of Object.entries(props)) {
      if (key in obj) errors.push(...validate(obj[key], sub, `${path}.${key}`));
    }

    if (schema.additionalProperties === false) {
      for (const key of Object.keys(obj)) {
        if (!(key in props)) errors.push({ path, message: `فیلد ناشناخته «${key}».` });
      }
    } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
      // `additionalProperties` as a schema is how a map is described — the
      // record uses it for `constraints` and `discovery.answers`, where the
      // keys are data and the values still have a shape. Skipping this branch
      // meant those values were never checked at all, which the negative test
      // caught: a discovery answer missing `at` and `source` validated clean.
      for (const [key, v] of Object.entries(obj)) {
        if (!(key in props)) {
          errors.push(...validate(v, schema.additionalProperties, `${path}.${key}`));
        }
      }
    }
  }

  return errors;
}

/** The whole job: a record in, a verdict out. */
export function validateRecord(record: unknown, schema: unknown): SchemaError[] {
  const schemaProblems = auditSchema(schema);
  if (schemaProblems.length) return schemaProblems;
  return validate(record, schema);
}
