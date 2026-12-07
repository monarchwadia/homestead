type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
};

// d~start(+action_input_guard, :sandbox.action_input)
export function validateActionInput(contract: unknown, action: string, input: unknown): string | null {
  const actions = (contract as { actions?: Record<string, { input?: Schema }> } | null)?.actions;
  const schema = actions?.[action]?.input;
  if (!schema) return null;
  return validateValue(schema, input, "input");
}

function validateValue(schema: Schema, value: unknown, path: string): string | null {
  if (schema.type === "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return `${path} must be an object.`;
    }
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in record)) return `${path}.${key} is required.`;
    }
    const props = schema.properties ?? {};
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(record)) {
        if (!(key in props)) return `${path}.${key} is not allowed.`;
      }
    }
    for (const [key, child] of Object.entries(props)) {
      if (key in record && record[key] !== undefined) {
        const error = validateValue(child, record[key], `${path}.${key}`);
        if (error) return error;
      }
    }
    return null;
  }
  if (schema.type === "string" && typeof value !== "string") return `${path} must be a string.`;
  if (schema.type === "number" && typeof value !== "number") return `${path} must be a number.`;
  if (schema.type === "integer" && !Number.isInteger(value)) return `${path} must be an integer.`;
  if (schema.type === "boolean" && typeof value !== "boolean") return `${path} must be a boolean.`;
  if (schema.type === "array" && !Array.isArray(value)) return `${path} must be an array.`;
  return null;
}
// d~end(+action_input_guard)
