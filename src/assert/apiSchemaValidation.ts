import { expect as baseExpect } from "@playwright/test";
import Ajv from "ajv";

const ajv = new Ajv({ strictTypes: false });

declare global {
  namespace PlaywrightTest {
    interface Matchers<R, T> {
      toMatchSchema(schema: object): R;
    }
  }
}

export const expect = baseExpect.extend({
  toMatchSchema(received: unknown, schema: object) {
    const validate = ajv.compile(schema);
    const pass = validate(received);
    const error = validate.errors?.[0];

    return {
      pass,
      message: () =>
        pass
          ? "Schema matched successfully"
          : error?.instancePath
            ? `Field: ${error.instancePath} is invalid. Cause: ${error.message}`
            : `Schema validation failed: ${error?.message}`,
    };
  },
});
