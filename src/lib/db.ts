import path from "path";
import { DuckDBInstance } from "@duckdb/node-api";

const DATA_DIR = path.join(process.cwd(), "data", "cleaned");

let _instance: DuckDBInstance | null = null;
let _init: Promise<DuckDBInstance> | null = null;

export async function getDB(): Promise<DuckDBInstance> {
  if (_instance) return _instance;
  if (_init) return _init;
  _init = (async () => {
    const inst = await DuckDBInstance.create(":memory:");
    const conn = await inst.connect();
    await conn.run(`CREATE VIEW goget AS SELECT * FROM '${DATA_DIR}/goget_fields.parquet'`);
    await conn.run(`CREATE VIEW power AS SELECT * FROM '${DATA_DIR}/power_facilities.parquet'`);
    _instance = inst;
    return inst;
  })();
  return _init;
}

export { DATA_DIR };
