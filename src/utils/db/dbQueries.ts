/** A parameterised query: `$1`, `$2`, ... in `text` bind to `values`. `name` labels the report attachment. */
export interface ParameterizedQuery {
  name?: string;
  text: string;
  values: unknown[];
}

/** Example queries. Keep SQL here, not in step files, so a schema change is fixed in one place. */
export const dbQueries = {
  serverInfo(): ParameterizedQuery {
    return {
      name: "Server info",
      text: "SELECT version() AS version, current_database() AS database_name, now() AS checked_at",
      values: [],
    };
  },

  echo(value: string): ParameterizedQuery {
    return { name: "Echo value", text: "SELECT $1::text AS echoed", values: [value] };
  },

  /** e.g. a row an API call should have written: `SELECT * FROM orders WHERE id = $1`. */
  rowById(table: string, id: string | number): ParameterizedQuery {
    if (!/^[a-z_][a-z0-9_.]*$/i.test(table)) throw new Error(`Refusing unsafe table name "${table}".`);
    return { name: `${table} by id`, text: `SELECT * FROM ${table} WHERE id = $1`, values: [id] };
  },
};
